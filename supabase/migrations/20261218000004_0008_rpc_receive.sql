-- 1단계-1 RPC ②: 받음·따로 읽음·완독일 수정·모임에서 빼기 (docs/db-schema.md 4장 + 설계 문서 5장·5.1절)
-- 0007의 헬퍼(_require_active, _lock_book, _log_event, _payload, _finished_at, _next_receiver)를 쓴다.
-- 규칙·검사 순서·실패 키는 TS 도메인(apps/web/src/domain/transition.ts)과 같다.
-- events.from_id/to_id: from = 바뀌기 전 보유자, to = 바뀐 뒤 받을 사람(pass_to) 또는 새 보유자.

-- T12 / T13: 받았어요 (pass_to 본인). 여러 권을 한 번에 받는다.
-- id 오름차순으로 잠가 교착을 피하고, 한 권이라도 실패하면 예외로 전체가 취소된다.
-- 책마다 검사 순서: 없음(notFound) → 받을 사람 아님 → 전달 중 상태 아님
create function public.mark_received(p_book_ids bigint[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor   uuid := public._require_active();
  v_id      bigint;
  v_book    public.books;
  v_removed jsonb;
begin
  if coalesce(cardinality(p_book_ids), 0) = 0 then
    raise exception using errcode = 'P0001', message = 'error.notFound';
  end if;

  for v_id in select distinct u from unnest(p_book_ids) as u order by u loop
    v_book := public._lock_book(v_id);
    if v_book.pass_to_id is distinct from v_actor then
      raise exception using errcode = 'P0001', message = 'error.notReceiver';
    end if;
    if v_book.status not in ('READY_TO_PASS', 'RETURNING', 'IN_TRANSIT') then
      raise exception using errcode = 'P0001', message = 'error.badState';
    end if;

    -- 받을 사람의 대기열 행은 받을 때 지운다 (설계 5.1)
    with d as (
      delete from public.requests where book_id = v_id and member_id = v_actor returning *
    )
    select coalesce(jsonb_agg(to_jsonb(d)), '[]'::jsonb) into v_removed from d;

    update public.books
    set holder_id  = v_actor,
        pass_to_id = null,
        -- T12 (Lois 결정 2026-12-18): 받는 사람이 주인이고, 주인이 직접 신청한 게 아니고(지운 행 없음),
        -- 남은 대기열이 없으면 읽었든 안 읽었든 집으로. 안 읽은 주인은 나중에 T8b로 읽기 시작한다.
        -- 그 외(주인이 신청해서 받은 경우 포함)는 T13 READING
        status = case
          when v_actor = v_book.owner_id and jsonb_array_length(v_removed) = 0
               and not exists (select 1 from public.requests where book_id = v_id)
          then 'AT_HOME' else 'READING' end::public.book_status,
        updated_at = now()
    where id = v_id;
    perform public._log_event(v_id, 'RECEIVE', v_book.holder_id, v_actor, public._payload(v_book, v_removed));
  end loop;
end $$;

-- T18: 따로 읽었어요 (안 읽은 멤버, 보유자 제외). 본인 대기열 행은 지운다.
-- pass_to 본인이 READY_TO_PASS/IN_TRANSIT에서 누르면 "취소 + 완독": T14~16처럼 재계산, 이벤트 CANCEL → SEPARATE_READ.
-- RETURNING의 pass_to(주인)는 반납을 계속 받는다 (재계산 없음).
-- 검사 순서: ARCHIVED → 이미 읽음 → 보유자 → 미래 날짜
create function public.mark_read_separately(p_book_id bigint, p_finished_on date default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor   uuid := public._require_active();
  v_book    public.books := public._lock_book(p_book_id);
  v_at      timestamptz;
  v_removed jsonb;
  v_pay     jsonb;
  v_next    uuid;
begin
  if v_book.status = 'ARCHIVED' then
    raise exception using errcode = 'P0001', message = 'error.archived';
  end if;
  if exists (select 1 from public.reads where book_id = p_book_id and member_id = v_actor) then
    raise exception using errcode = 'P0001', message = 'error.alreadyRead';
  end if;
  if v_actor = v_book.holder_id then
    raise exception using errcode = 'P0001', message = 'error.isHolder';
  end if;
  v_at := public._finished_at(p_finished_on);

  insert into public.reads (book_id, member_id, via, finished_at)
  values (p_book_id, v_actor, 'SEPARATE', v_at);

  with d as (
    delete from public.requests where book_id = p_book_id and member_id = v_actor returning *
  )
  select coalesce(jsonb_agg(to_jsonb(d)), '[]'::jsonb) into v_removed from d;
  v_pay := public._payload(v_book, v_removed);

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
    perform public._log_event(p_book_id, 'CANCEL', v_book.holder_id, v_next, v_pay);
    perform public._log_event(p_book_id, 'SEPARATE_READ', v_book.holder_id, v_next, v_pay);
  else
    perform public._log_event(p_book_id, 'SEPARATE_READ', v_book.holder_id, v_book.pass_to_id, v_pay);
  end if;
end $$;

-- 완독일 고치기: 본인 reads 행만. 책 상태는 그대로. ARCHIVED 책도 허용 (결산 기록)
-- 검사 순서: 읽은 사람 아님 → 날짜 없음(badState) → 미래 날짜
-- payload에는 고치기 전 reads 행(read)도 남긴다 (되돌리기용)
create function public.update_finished_at(p_book_id bigint, p_finished_on date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public._require_active();
  v_book  public.books := public._lock_book(p_book_id);
  v_read  public.reads;
  v_at    timestamptz;
begin
  select * into v_read from public.reads where book_id = p_book_id and member_id = v_actor for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'error.notReader';
  end if;
  -- 고칠 날짜는 꼭 있어야 한다 (null을 오늘로 보지 않음)
  if p_finished_on is null then
    raise exception using errcode = 'P0001', message = 'error.badState';
  end if;
  v_at := public._finished_at(p_finished_on);

  update public.reads set finished_at = v_at, finished_at_edited = true
  where book_id = p_book_id and member_id = v_actor;
  perform public._log_event(p_book_id, 'EDIT', v_book.holder_id, v_book.pass_to_id,
    public._payload(v_book) || jsonb_build_object('read', to_jsonb(v_read)));
end $$;

-- T19: 모임에서 빼기 (주인이 책을 갖고 있을 때만: AT_HOME, 또는 주인이 보유한 READING). 대기열은 지운다.
-- 이 두 상태는 제약상 pass_to가 없으므로 지울 pass_to도 없다. reads는 지우지 않는다 (결산).
-- 검사 순서: ARCHIVED → 주인 아님 → 주인이 갖고 있지 않음
create function public.archive_book(p_book_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor   uuid := public._require_active();
  v_book    public.books := public._lock_book(p_book_id);
  v_removed jsonb;
begin
  if v_book.status = 'ARCHIVED' then
    raise exception using errcode = 'P0001', message = 'error.archived';
  end if;
  if v_actor <> v_book.owner_id then
    raise exception using errcode = 'P0001', message = 'error.notOwner';
  end if;
  if not (v_book.status = 'AT_HOME' or (v_book.status = 'READING' and v_book.holder_id = v_book.owner_id)) then
    raise exception using errcode = 'P0001', message = 'error.badState';
  end if;

  with d as (
    delete from public.requests where book_id = p_book_id returning *
  )
  select coalesce(jsonb_agg(to_jsonb(d) order by d.priority, d.requested_at, d.member_id), '[]'::jsonb)
  into v_removed from d;

  update public.books set status = 'ARCHIVED', updated_at = now() where id = p_book_id;
  perform public._log_event(p_book_id, 'ARCHIVE', v_book.holder_id, null, public._payload(v_book, v_removed));
end $$;

-- 실행 권한: 로그인한 사용자(authenticated)만. pending·removed는 함수 안에서 거부한다
revoke execute on function
  public.mark_received(bigint[]),
  public.mark_read_separately(bigint, date),
  public.update_finished_at(bigint, date),
  public.archive_book(bigint)
from public, anon, service_role;
grant execute on function
  public.mark_received(bigint[]),
  public.mark_read_separately(bigint, date),
  public.update_finished_at(bigint, date),
  public.archive_book(bigint)
to authenticated;
