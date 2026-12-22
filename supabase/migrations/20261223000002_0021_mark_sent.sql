-- 1단계 홈: [보냈어요] (T11 mark_sent) + 전달 중인 반납 규칙 + 보냄 알림.
-- 전달 중인 반납 = IN_TRANSIT 인데 받을 사람(주인)의 신청 행이 없음 (RETURNING 에서 보냄).
--   · cancel_request / mark_read_separately: 신청 행이 있을 때만 재계산 (주인은 반납을 계속 받음)
--   · mark_received T12b: 반납을 받았는데 그사이 신청자가 있으면 주인 → 다음 사람 READY_TO_PASS
-- 웹 domain/transition.ts 와 같은 규칙, 같은 시나리오 표(book-transitions.json)로 검사한다.

-- T11: 보냈어요. 보유자만, READY_TO_PASS / RETURNING → IN_TRANSIT (받을 사람 그대로).
-- 여러 권을 한 번에 (홈의 받는 사람별 묶음). 하나라도 안 되면 전부 취소.
-- p_to: 화면에서 본 받는 사람. 그사이 받는 사람이 바뀌었으면(취소 등) badState 로 전부 되돌린다
--       (택배는 화면의 사람에게 갔는데 다른 사람에게 '보냈어요' 알림이 가지 않게).
-- 검사 순서: (권마다) ARCHIVED → 보유자 아님 → 상태 → 받는 사람 다름
create function public.mark_sent(p_book_ids bigint[], p_to uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public._require_active();
  v_id    bigint;
  v_book  public.books;
begin
  if coalesce(cardinality(p_book_ids), 0) = 0 then
    raise exception using errcode = 'P0001', message = 'error.notFound';
  end if;

  for v_id in select distinct u from unnest(p_book_ids) as u order by u loop
    v_book := public._lock_book(v_id);
    if v_book.status = 'ARCHIVED' then
      raise exception using errcode = 'P0001', message = 'error.archived';
    end if;
    if v_book.holder_id is distinct from v_actor then
      raise exception using errcode = 'P0001', message = 'error.notHolder';
    end if;
    if v_book.status not in ('READY_TO_PASS', 'RETURNING') or v_book.pass_to_id is distinct from p_to then
      raise exception using errcode = 'P0001', message = 'error.badState';
    end if;

    update public.books set status = 'IN_TRANSIT', updated_at = now() where id = v_id;
    perform public._log_event(v_id, 'SEND', v_actor, v_book.pass_to_id, public._payload(v_book));
  end loop;
end $$;
revoke execute on function public.mark_sent(bigint[], uuid) from public, anon, service_role;
grant execute on function public.mark_sent(bigint[], uuid) to authenticated;

create or replace function public.cancel_request(p_book_id bigint) returns void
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

  -- 신청해서 받을 차례인 사람만 재계산 (지운 신청 행이 있음). 전달 중인 반납의 주인은 신청 행이 없어 notQueued
  if v_book.pass_to_id = v_actor and v_book.status in ('READY_TO_PASS', 'IN_TRANSIT')
     and jsonb_array_length(v_removed) > 0 then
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

create or replace function public.mark_received(p_book_ids bigint[]) returns void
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

    -- T12b: 주인이 반납을 받았는데(신청 행 없음) 그사이 신청한 사람이 있으면 다음 사람에게 보낼 차례
    if v_actor = v_book.owner_id and jsonb_array_length(v_removed) = 0
       and exists (select 1 from public.requests where book_id = v_id) then
      update public.books
      set holder_id  = v_actor,
          pass_to_id = public._next_receiver(v_id, array[v_actor]),
          status     = 'READY_TO_PASS',
          updated_at = now()
      where id = v_id;
      perform public._log_event(v_id, 'RECEIVE', v_book.holder_id, v_actor, public._payload(v_book, v_removed));
      continue;
    end if;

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

create or replace function public.mark_read_separately(p_book_id bigint, p_finished_on date default null) returns void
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

  -- 전달 중인 반납의 주인(신청 행 없음)은 반납을 계속 받는다 (재계산 없음, RETURNING과 같음)
  if v_book.pass_to_id = v_actor and v_book.status in ('READY_TO_PASS', 'IN_TRANSIT')
     and jsonb_array_length(v_removed) > 0 then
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

create or replace function public._events_push() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_title   text;
  v_owner   uuid;
  v_pass_to uuid;
  v_ids     text := new.book_id::text;
  v_rcpt    uuid[] := '{}';
  v_kind    public.push_kind[] := '{}';
  v_params  jsonb[] := '{}';
  v_seen    uuid[] := '{}';
  v_member  uuid;
  i         int;
begin
  begin
    if new.book_id is null
       or new.type not in ('FINISH', 'CANCEL', 'REQUEST', 'RECEIVE', 'RECLAIM', 'REGISTER', 'SEND') then
      return null;
    end if;

    select b.title, b.owner_id into v_title, v_owner from public.books b where b.id = new.book_id;
    if not found then
      return null;
    end if;

    if new.type = 'FINISH' then
      -- 다 읽음 → 다음 받을 사람에게 "보내 줄 거예요"
      if new.to_id is not null then
        v_rcpt   := v_rcpt   || new.to_id;
        v_kind   := v_kind   || 'book_coming'::public.push_kind;
        v_params := v_params || jsonb_build_object(
          'from', (select display_name from public.members where id = new.from_id),
          'title', v_title, 'book_id', v_ids);
      end if;

    elsif new.type = 'CANCEL' then
      -- 받을 차례인 사람이 취소했을 때만 (대기열 사람의 취소는 알림 없음)
      v_pass_to := nullif(new.payload -> 'book' ->> 'pass_to_id', '')::uuid;
      if v_pass_to is not null and v_pass_to = new.actor_id then
        if new.to_id is not null then
          v_rcpt   := v_rcpt   || new.to_id;
          v_kind   := v_kind   || 'book_coming'::public.push_kind;
          v_params := v_params || jsonb_build_object(
            'from', (select display_name from public.members where id = new.from_id),
            'title', v_title, 'book_id', v_ids);
          v_rcpt   := v_rcpt   || new.from_id;
          v_kind   := v_kind   || 'book_receiver_changed'::public.push_kind;
          v_params := v_params || jsonb_build_object(
            'to', (select display_name from public.members where id = new.to_id),
            'title', v_title, 'book_id', v_ids);
        else
          v_rcpt   := v_rcpt   || new.from_id;
          v_kind   := v_kind   || 'book_request_canceled'::public.push_kind;
          v_params := v_params || jsonb_build_object(
            'actor', (select display_name from public.members where id = new.actor_id),
            'title', v_title, 'book_id', v_ids);
        end if;
      end if;

    elsif new.type = 'REQUEST' then
      -- 바로 받을 차례가 된 신청만 (대기열 신청은 to_id 없음, 주인 T8b는 to_id = from_id)
      if new.to_id is not null and new.to_id is distinct from new.from_id then
        v_rcpt   := v_rcpt   || new.from_id;
        v_kind   := v_kind   || 'book_requested'::public.push_kind;
        v_params := v_params || jsonb_build_object(
          'to', (select display_name from public.members where id = new.to_id),
          'title', v_title, 'book_id', v_ids);
      end if;

    elsif new.type = 'RECEIVE' then
      v_rcpt   := v_rcpt   || new.from_id;
      v_kind   := v_kind   || 'book_received'::public.push_kind;
      v_params := v_params || jsonb_build_object(
        'to', (select display_name from public.members where id = new.to_id),
        'title', v_title, 'book_id', v_ids);
      -- T12b (0021): 주인이 반납을 받았는데 신청자가 있어 바로 보낼 차례가 됨 → 다음 사람에게 "보내 줄 거예요"
      select b.pass_to_id into v_pass_to from public.books b
      where b.id = new.book_id and b.status = 'READY_TO_PASS' and b.holder_id = new.to_id;
      if v_pass_to is not null then
        v_rcpt   := v_rcpt   || v_pass_to;
        v_kind   := v_kind   || 'book_coming'::public.push_kind;
        v_params := v_params || jsonb_build_object(
          'from', (select display_name from public.members where id = new.to_id),
          'title', v_title, 'book_id', v_ids);
      end if;

    elsif new.type = 'RECLAIM' then
      v_rcpt   := v_rcpt   || new.from_id;
      v_kind   := v_kind   || 'book_reclaim'::public.push_kind;
      v_params := v_params || jsonb_build_object(
        'owner', (select display_name from public.members where id = v_owner),
        'title', v_title, 'book_id', v_ids);

    elsif new.type = 'SEND' then
      -- 보냈어요 → 받을 사람에게. 한 번에 여러 권을 보내면 알림 하나로 묶는다:
      -- 같은 트랜잭션(created_at = now())에서 같은 사람에게 이미 넣은 행이 아직 안 나갔으면 그 행을 "외 N권"으로 고친다.
      -- (발송은 커밋 뒤에 행 id로 다시 읽으므로 고친 내용이 나간다)
      if new.to_id is not null and new.to_id is distinct from new.actor_id
         and exists (select 1 from public.members where id = new.to_id and status = 'active') then
        update public.push_outbox o
        set kind   = 'book_sent_many',
            params = o.params || jsonb_build_object(
                       'more', (coalesce((o.params ->> 'more')::int, 0) + 1)::text)
        where o.id = (
          select id from public.push_outbox
          where recipient_id = new.to_id and kind in ('book_sent', 'book_sent_many')
            and created_at = now() and status = 'pending'
          order by id limit 1);
        if not found then
          perform public._enqueue_push(new.to_id, 'book_sent', jsonb_build_object(
            'from', (select display_name from public.members where id = new.from_id),
            'title', v_title, 'book_id', v_ids));
        end if;
      end if;
      return null;

    elsif new.type = 'REGISTER' then
      for v_member in
        select id from public.members where status = 'active' order by created_at, id
      loop
        v_rcpt   := v_rcpt   || v_member;
        v_kind   := v_kind   || 'book_registered'::public.push_kind;
        v_params := v_params || jsonb_build_object('title', v_title, 'book_id', v_ids);
      end loop;
    end if;

    -- 본인 제외, active만, 같은 사람 한 번만 (먼저 모은 것이 이긴다)
    for i in 1 .. coalesce(array_length(v_rcpt, 1), 0) loop
      continue when v_rcpt[i] is null
                 or v_rcpt[i] is not distinct from new.actor_id
                 or v_rcpt[i] = any (v_seen)
                 or not exists (select 1 from public.members where id = v_rcpt[i] and status = 'active');
      v_seen := v_seen || v_rcpt[i];
      perform public._enqueue_push(v_rcpt[i], v_kind[i], v_params[i]);
    end loop;
  exception when others then
    raise warning 'events push failed for event % (%)', new.id, sqlstate;
  end;
  return null;
end $$;
revoke execute on function public._events_push() from public, anon, authenticated;
