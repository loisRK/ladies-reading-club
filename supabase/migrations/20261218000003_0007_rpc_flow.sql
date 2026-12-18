-- 1단계-1 RPC ①: 등록·신청·취소·다 읽음·돌려받기 (docs/db-schema.md 4장 + 설계 문서 5장·5.1절)
-- TS 도메인(apps/web/src/domain/transition.ts)과 같은 규칙, 같은 검사 순서, 같은 실패 키.
-- 시나리오 표(book-transitions.json)에서 생성한 pgTAP(supabase/tests/scenarios/)으로 양쪽을 같이 검사한다.
--
-- 공통 흐름 (한 트랜잭션): active 확인 → 책 행 잠금(for update) → 권한 → 상태 검증 → 변경 → events 기록.
-- 실패는 errcode P0001 + message = i18n 키 (error.*).
-- events.from_id/to_id: 책이 가는 방향. from = 지금 보유자, to = 바뀐 뒤 받을 사람(pass_to) 또는 새 보유자.
-- events.payload: { book: 바뀌기 전 books 행, removed_requests: 지운 requests 행 목록 } (2단계 되돌리기용)

-- ---------- 내부 헬퍼 (RPC 안에서만 씀, 클라이언트 실행 불가) ----------

-- active 멤버인지 확인하고 본인 id를 돌려준다
create function public._require_active() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (
    select 1 from public.members where id = v_uid and status = 'active'
  ) then
    raise exception using errcode = 'P0001', message = 'error.notActiveMember';
  end if;
  return v_uid;
end $$;

-- 책 행을 잠그고 돌려준다. 없으면 error.notFound
create function public._lock_book(p_book_id bigint) returns public.books
language plpgsql security definer set search_path = '' as $$
declare
  v_book public.books;
begin
  select * into v_book from public.books where id = p_book_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'error.notFound';
  end if;
  return v_book;
end $$;

-- 이벤트 한 줄 기록 (actor = 로그인한 본인). events는 append only
create function public._log_event(p_book_id bigint, p_type text, p_from_id uuid, p_to_id uuid, p_payload jsonb)
returns void
language sql security definer set search_path = '' as $$
  insert into public.events (book_id, actor_id, type, from_id, to_id, payload)
  values (p_book_id, auth.uid(), p_type, p_from_id, p_to_id, p_payload);
$$;

-- 되돌리기용 payload: 바뀌기 전 책 행 + 지운 requests 행
create function public._payload(p_book public.books, p_removed jsonb default '[]'::jsonb) returns jsonb
language sql immutable security definer set search_path = '' as $$
  select jsonb_build_object('book', to_jsonb(p_book), 'removed_requests', coalesce(p_removed, '[]'::jsonb));
$$;

-- 완독일(Asia/Seoul 날짜) → 저장 시각. 없거나 오늘 → now(), 지난 날 → 그날 12:00 Asia/Seoul, 미래 → error.futureDate
create function public._finished_at(p_on date) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if p_on is null or p_on = v_today then
    return now();
  elsif p_on > v_today then
    raise exception using errcode = 'P0001', message = 'error.futureDate';
  end if;
  return (p_on + time '12:00') at time zone 'Asia/Seoul';
end $$;

-- 다음 받을 사람: 대기열(priority → requested_at 순)에서 p_exclude(보유자·pass_to)를 뺀 첫 사람. 없으면 null
create function public._next_receiver(p_book_id bigint, p_exclude uuid[]) returns uuid
language sql stable security definer set search_path = '' as $$
  select r.member_id
  from public.requests r
  where r.book_id = p_book_id
    and not (r.member_id = any (array_remove(coalesce(p_exclude, '{}'), null)))
  order by r.priority, r.requested_at, r.member_id
  limit 1;
$$;

revoke execute on function
  public._require_active(),
  public._lock_book(bigint),
  public._log_event(bigint, text, uuid, uuid, jsonb),
  public._payload(public.books, jsonb),
  public._finished_at(date),
  public._next_receiver(bigint, uuid[])
from public, anon, authenticated, service_role;

-- ---------- RPC ----------

-- T1 / T2 / T2b: 책 등록. 다른 active 멤버를 주인으로 지정할 수 있다 (등록자는 created_by).
-- 같은 ISBN이라도 막지 않는다 (설계 5.1절). REGISTER payload의 book은 null(이전 행 없음), mode를 함께 남긴다
-- (읽기 시작일 계산에서 READ_NOW 등록만 시작으로 본다).
create function public.register_book(
  p_isbn text, p_title text, p_author text, p_publisher text, p_cover_url text,
  p_owner_id uuid, p_mode public.register_mode
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_actor   uuid := public._require_active();
  v_book_id bigint;
begin
  -- 입력 검사: 등록 방식과 제목(빈칸 제외)은 꼭 있어야 한다
  if p_mode is null or nullif(btrim(p_title), '') is null then
    raise exception using errcode = 'P0001', message = 'error.badState';
  end if;
  if p_owner_id is null or not exists (
    select 1 from public.members where id = p_owner_id and status = 'active'
  ) then
    raise exception using errcode = 'P0001', message = 'error.ownerNotActive';
  end if;

  insert into public.books (isbn, title, author, publisher, cover_url, owner_id, holder_id, status, created_by)
  values (p_isbn, p_title, p_author, p_publisher, p_cover_url, p_owner_id, p_owner_id,
          case when p_mode = 'READ_NOW' then 'READING' else 'AT_HOME' end::public.book_status,
          v_actor)
  returning id into v_book_id;

  if p_mode = 'ALREADY_READ' then
    insert into public.reads (book_id, member_id, via) values (v_book_id, p_owner_id, 'CIRCULATION');
  end if;

  perform public._log_event(v_book_id, 'REGISTER', null, p_owner_id,
    jsonb_build_object('book', null, 'removed_requests', '[]'::jsonb, 'mode', p_mode));
  return v_book_id;
end $$;

-- T7 / T8 / T8b / T9 / T10: 읽고 싶어요.
-- 검사 순서: ARCHIVED → 이미 읽음 → 보유자(AT_HOME 제외) → 이미 대기열·pass_to → 같은 ISBN 다른 책
create function public.request_book(p_book_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public._require_active();
  v_book  public.books := public._lock_book(p_book_id);
begin
  if v_book.status = 'ARCHIVED' then
    raise exception using errcode = 'P0001', message = 'error.archived';
  end if;
  if exists (select 1 from public.reads where book_id = p_book_id and member_id = v_actor) then
    raise exception using errcode = 'P0001', message = 'error.alreadyRead';
  end if;
  -- AT_HOME의 보유자는 안 읽은 주인 → T8b
  if v_actor = v_book.holder_id and v_book.status <> 'AT_HOME' then
    raise exception using errcode = 'P0001', message = 'error.isHolder';
  end if;
  if v_book.pass_to_id = v_actor
     or exists (select 1 from public.requests where book_id = p_book_id and member_id = v_actor) then
    raise exception using errcode = 'P0001', message = 'error.alreadyQueued';
  end if;
  -- 같은 ISBN의 다른 책(ARCHIVED 아님)을 읽었거나, 갖고 있거나, 대기열·pass_to에 있으면 거부. ISBN null이면 검사 안 함.
  -- 같은 ISBN 신청끼리는 ISBN 단위 잠금으로 순서를 세운다.
  if v_book.isbn is not null then
    perform pg_advisory_xact_lock(hashtext('isbn:' || v_book.isbn));
    if exists (
      select 1 from public.books o
      where o.isbn = v_book.isbn and o.id <> p_book_id and o.status <> 'ARCHIVED'
        and (o.holder_id = v_actor
             or o.pass_to_id = v_actor
             or exists (select 1 from public.reads   x where x.book_id = o.id and x.member_id = v_actor)
             or exists (select 1 from public.requests x where x.book_id = o.id and x.member_id = v_actor))
    ) then
      raise exception using errcode = 'P0001', message = 'error.sameIsbnBusy';
    end if;
  end if;

  if v_book.status = 'AT_HOME' and v_actor = v_book.holder_id then
    -- T8b: 주인이 안 읽은 채 집에 있는 책을 직접 읽기 시작 (대기열·전달 없음)
    update public.books set status = 'READING', updated_at = now() where id = p_book_id;
    perform public._log_event(p_book_id, 'REQUEST', v_book.holder_id, v_actor, public._payload(v_book));
    return;
  end if;

  insert into public.requests (book_id, member_id) values (p_book_id, v_actor);
  if v_book.status in ('HOLDING', 'AT_HOME', 'RETURNING') then
    -- T7 / T8 / T9: 신청자에게 바로 보낼 차례
    update public.books set status = 'READY_TO_PASS', pass_to_id = v_actor, updated_at = now()
    where id = p_book_id;
    perform public._log_event(p_book_id, 'REQUEST', v_book.holder_id, v_actor, public._payload(v_book));
  else
    -- T10: READING / READY_TO_PASS / IN_TRANSIT는 대기열 뒤에 선다
    perform public._log_event(p_book_id, 'REQUEST', v_book.holder_id, null, public._payload(v_book));
  end if;
end $$;

-- T14 / T15 / T16 (pass_to 본인이 취소 → 재계산) / T17 (대기열 본인)
create function public.cancel_request(p_book_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor   uuid := public._require_active();
  v_book    public.books := public._lock_book(p_book_id);
  v_removed jsonb;
  v_next    uuid;
begin
  with d as (
    delete from public.requests where book_id = p_book_id and member_id = v_actor returning *
  )
  select coalesce(jsonb_agg(to_jsonb(d)), '[]'::jsonb) into v_removed from d;

  if v_book.pass_to_id = v_actor and v_book.status in ('READY_TO_PASS', 'IN_TRANSIT') then
    v_next := public._next_receiver(p_book_id, array[v_book.holder_id]);
    if v_next is not null then
      update public.books set status = 'READY_TO_PASS', pass_to_id = v_next, updated_at = now()
      where id = p_book_id;
    else
      update public.books
      set status = case when v_book.holder_id = v_book.owner_id then 'AT_HOME' else 'HOLDING' end::public.book_status,
          pass_to_id = null, updated_at = now()
      where id = p_book_id;
    end if;
    perform public._log_event(p_book_id, 'CANCEL', v_book.holder_id, v_next, public._payload(v_book, v_removed));
  elsif jsonb_array_length(v_removed) > 0 then
    perform public._log_event(p_book_id, 'CANCEL', v_book.holder_id, v_book.pass_to_id, public._payload(v_book, v_removed));
  else
    raise exception using errcode = 'P0001', message = 'error.notQueued';
  end if;
end $$;

-- T3 / T4 / T5: 다 읽었어요 (보유자). 대기자 없고 보유자≠주인이면 HOLDING (반납하지 않고 보관)
-- 검사 순서: ARCHIVED → 보유자 아님 → READING 아님 → 이미 읽음 → 미래 날짜
create function public.finish_reading(p_book_id bigint, p_finished_on date default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public._require_active();
  v_book  public.books := public._lock_book(p_book_id);
  v_at    timestamptz;
  v_next  uuid;
  v_pay   jsonb;
begin
  if v_book.status = 'ARCHIVED' then
    raise exception using errcode = 'P0001', message = 'error.archived';
  end if;
  if v_actor <> v_book.holder_id then
    raise exception using errcode = 'P0001', message = 'error.notHolder';
  end if;
  if v_book.status <> 'READING' then
    raise exception using errcode = 'P0001', message = 'error.badState';
  end if;
  if exists (select 1 from public.reads where book_id = p_book_id and member_id = v_actor) then
    raise exception using errcode = 'P0001', message = 'error.alreadyRead';
  end if;
  v_at := public._finished_at(p_finished_on);

  insert into public.reads (book_id, member_id, via, finished_at)
  values (p_book_id, v_actor, 'CIRCULATION', v_at);

  v_pay  := public._payload(v_book);
  v_next := public._next_receiver(p_book_id, array[v_book.holder_id, v_book.pass_to_id]);
  if v_next is not null then
    -- T3
    update public.books set status = 'READY_TO_PASS', pass_to_id = v_next, updated_at = now() where id = p_book_id;
    perform public._log_event(p_book_id, 'FINISH', v_book.holder_id, v_next, v_pay);
  elsif v_book.holder_id = v_book.owner_id then
    -- T4
    update public.books set status = 'AT_HOME', updated_at = now() where id = p_book_id;
    perform public._log_event(p_book_id, 'FINISH', v_book.holder_id, null, v_pay);
  else
    -- T5: 마지막 사람이 보관
    update public.books set status = 'HOLDING', updated_at = now() where id = p_book_id;
    perform public._log_event(p_book_id, 'FINISH', v_book.holder_id, null, v_pay);
    perform public._log_event(p_book_id, 'HOLD', v_book.holder_id, null, v_pay);
  end if;
end $$;

-- T6: 돌려받기 (주인, HOLDING일 때만). 주인이 아직 안 읽었어도 허용
-- 검사 순서: ARCHIVED → 주인 아님 → HOLDING 아님
create function public.reclaim_book(p_book_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public._require_active();
  v_book  public.books := public._lock_book(p_book_id);
begin
  if v_book.status = 'ARCHIVED' then
    raise exception using errcode = 'P0001', message = 'error.archived';
  end if;
  if v_actor <> v_book.owner_id then
    raise exception using errcode = 'P0001', message = 'error.notOwner';
  end if;
  if v_book.status <> 'HOLDING' then
    raise exception using errcode = 'P0001', message = 'error.badState';
  end if;

  update public.books set status = 'RETURNING', pass_to_id = v_book.owner_id, updated_at = now()
  where id = p_book_id;
  perform public._log_event(p_book_id, 'RECLAIM', v_book.holder_id, v_book.owner_id, public._payload(v_book));
end $$;

-- 실행 권한: 로그인한 사용자(authenticated)만. pending·removed는 함수 안에서 거부한다
revoke execute on function
  public.register_book(text, text, text, text, text, uuid, public.register_mode),
  public.request_book(bigint),
  public.cancel_request(bigint),
  public.finish_reading(bigint, date),
  public.reclaim_book(bigint)
from public, anon, service_role;
grant execute on function
  public.register_book(text, text, text, text, text, uuid, public.register_mode),
  public.request_book(bigint),
  public.cancel_request(bigint),
  public.finish_reading(bigint, date),
  public.reclaim_book(bigint)
to authenticated;
