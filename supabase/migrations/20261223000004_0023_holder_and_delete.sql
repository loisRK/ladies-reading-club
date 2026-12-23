-- 2026-12-23 Lois 승인: 지금 가진 사람(등록·수정), 책 삭제(숨기기) 넓히기.
-- TS domain/transition.ts(register·setHolder·archive)와 같은 규칙, 같은 시나리오 표(book-transitions.json)로 양쪽을 검사한다.

-- 1. register_book: 지금 가진 멤버(p_holder_id)와 그 사람이 다 읽었는지(p_holder_done)
--    다른 멤버가 가졌으면: READ_NOW는 거부(badState), 그 멤버가 active가 아니면 badHolder,
--    다 읽음 → HOLDING + 그 사람 reads, 읽는 중 → READING. 주인 본인이면 기존과 같음.
drop function public.register_book(text, text, text, text, text, uuid, public.register_mode);
create function public.register_book(
  p_isbn text, p_title text, p_author text, p_publisher text, p_cover_url text,
  p_owner_id uuid, p_mode public.register_mode,
  p_holder_id uuid default null, p_holder_done boolean default false
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_actor     uuid := public._require_active();
  v_book_id   bigint;
  v_isbn      text := nullif(public._trim_ws(coalesce(p_isbn, '')), '');
  v_title     text := public._trim_ws(coalesce(p_title, ''));
  v_author    text := nullif(public._trim_ws(coalesce(p_author, '')), '');
  v_publisher text := nullif(public._trim_ws(coalesce(p_publisher, '')), '');
  v_cover     text := nullif(public._trim_ws(coalesce(p_cover_url, '')), '');
  v_holder    uuid := case when p_holder_id is null or p_holder_id = p_owner_id then null else p_holder_id end;
  v_done      boolean := coalesce(p_holder_done, false);
  v_status    public.book_status;
begin
  if p_mode is null or v_title = '' then
    raise exception using errcode = 'P0001', message = 'error.badState';
  end if;
  if p_owner_id is null or not exists (
    select 1 from public.members where id = p_owner_id and status = 'active'
  ) then
    raise exception using errcode = 'P0001', message = 'error.ownerNotActive';
  end if;
  if v_holder is not null then
    if p_mode = 'READ_NOW' then
      raise exception using errcode = 'P0001', message = 'error.badState';
    end if;
    if not exists (select 1 from public.members where id = v_holder and status = 'active') then
      raise exception using errcode = 'P0001', message = 'error.badHolder';
    end if;
  end if;
  if char_length(v_title) > 200
     or (v_author is not null and char_length(v_author) > 100)
     or (v_publisher is not null and char_length(v_publisher) > 100)
     or (v_cover is not null and (v_cover not like 'https://%' or char_length(v_cover) > 500))
     or (v_isbn is not null and v_isbn !~ '^[0-9]{13}$') then
    raise exception using errcode = 'P0001', message = 'error.badBookInfo';
  end if;

  v_status := case
    when v_holder is not null then (case when v_done then 'HOLDING' else 'READING' end)
    when p_mode = 'READ_NOW' then 'READING'
    else 'AT_HOME' end::public.book_status;

  insert into public.books (isbn, title, author, publisher, cover_url, owner_id, holder_id, status, created_by)
  values (v_isbn, v_title, v_author, v_publisher, v_cover, p_owner_id, coalesce(v_holder, p_owner_id), v_status, v_actor)
  returning id into v_book_id;

  if p_mode = 'ALREADY_READ' then
    insert into public.reads (book_id, member_id, via) values (v_book_id, p_owner_id, 'CIRCULATION');
  end if;
  if v_holder is not null and v_done then
    insert into public.reads (book_id, member_id, via) values (v_book_id, v_holder, 'CIRCULATION');
  end if;

  perform public._log_event(v_book_id, 'REGISTER', null, p_owner_id,
    jsonb_build_object('book', null, 'removed_requests', '[]'::jsonb, 'mode', p_mode)
    || case when v_holder is null then '{}'::jsonb
            else jsonb_build_object('holder', v_holder, 'holder_done', v_done) end);
  return v_book_id;
end $$;

revoke execute on function public.register_book(text, text, text, text, text, uuid, public.register_mode, uuid, boolean) from public, anon, service_role;
grant execute on function public.register_book(text, text, text, text, text, uuid, public.register_mode, uuid, boolean) to authenticated;

-- 2. set_book_holder: 주인이 지금 가진 사람을 바로잡는다.
--    순서: active → 잠금(없으면 notFound) → ARCHIVED → 주인 → 배송 중(IN_TRANSIT·RETURNING) → 새 보유자 active → 받을 차례인 사람이면 거부.
--    새 보유자가 다 읽었으면(이미 읽은 기록 포함) 대기열 첫 사람에게 보낼 차례, 없으면 보관(주인이면 책장). 읽는 중이면 READING.
--    새 보유자의 신청은 지운다. 이벤트 FORCE_TRANSFER (from = 전 보유자, to = 새 보유자).
create function public.set_book_holder(p_book_id bigint, p_holder_id uuid, p_holder_done boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor   uuid := public._require_active();
  v_book    public.books := public._lock_book(p_book_id);
  v_done    boolean;
  v_next    uuid;
  v_removed jsonb;
begin
  if v_book.status = 'ARCHIVED' then
    raise exception using errcode = 'P0001', message = 'error.archived';
  end if;
  if v_actor <> v_book.owner_id then
    raise exception using errcode = 'P0001', message = 'error.notOwner';
  end if;
  if v_book.status in ('IN_TRANSIT', 'RETURNING') then
    raise exception using errcode = 'P0001', message = 'error.badState';
  end if;
  if p_holder_id is null or not exists (select 1 from public.members where id = p_holder_id and status = 'active') then
    raise exception using errcode = 'P0001', message = 'error.badHolder';
  end if;
  if p_holder_id = v_book.pass_to_id then
    raise exception using errcode = 'P0001', message = 'error.badState';
  end if;

  v_done := coalesce(p_holder_done, false)
            or exists (select 1 from public.reads where book_id = p_book_id and member_id = p_holder_id);
  if v_done then
    insert into public.reads (book_id, member_id, via) values (p_book_id, p_holder_id, 'CIRCULATION')
    on conflict (book_id, member_id) do nothing;
  end if;

  with d as (
    delete from public.requests where book_id = p_book_id and member_id = p_holder_id returning *
  )
  select coalesce(jsonb_agg(to_jsonb(d)), '[]'::jsonb) into v_removed from d;

  if not v_done then
    update public.books set holder_id = p_holder_id, status = 'READING', pass_to_id = null, updated_at = now()
    where id = p_book_id;
  else
    select member_id into v_next from public.requests where book_id = p_book_id
    order by priority, requested_at, member_id limit 1;
    update public.books
    set holder_id = p_holder_id,
        status = case when v_next is not null then 'READY_TO_PASS'
                      when p_holder_id = v_book.owner_id then 'AT_HOME'
                      else 'HOLDING' end::public.book_status,
        pass_to_id = v_next,
        updated_at = now()
    where id = p_book_id;
  end if;

  perform public._log_event(p_book_id, 'FORCE_TRANSFER', v_book.holder_id, p_holder_id,
    public._payload(v_book, v_removed) || jsonb_build_object('holder_done', v_done));
end $$;

revoke execute on function public.set_book_holder(bigint, uuid, boolean) from public, anon, service_role;
grant execute on function public.set_book_holder(bigint, uuid, boolean) to authenticated;

-- 3. archive_book(책 삭제 = 숨기기): 배송 중(IN_TRANSIT·RETURNING)만 아니면 언제든. 신청은 함께 지운다.
create or replace function public.archive_book(p_book_id bigint) returns void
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
  if v_book.status in ('IN_TRANSIT', 'RETURNING') then
    raise exception using errcode = 'P0001', message = 'error.badState';
  end if;

  with d as (
    delete from public.requests where book_id = p_book_id returning *
  )
  select coalesce(jsonb_agg(to_jsonb(d) order by d.priority, d.requested_at, d.member_id), '[]'::jsonb)
  into v_removed from d;

  update public.books set status = 'ARCHIVED', pass_to_id = null, updated_at = now() where id = p_book_id;
  perform public._log_event(p_book_id, 'ARCHIVE', v_book.holder_id, null, public._payload(v_book, v_removed));
end $$;

-- 4. 알림: FORCE_TRANSFER로 바로 보낼 차례가 되면 새로 가진 사람에게 book_requested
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
       or new.type not in ('FINISH', 'CANCEL', 'REQUEST', 'RECEIVE', 'RECLAIM', 'REGISTER', 'SEND', 'FORCE_TRANSFER') then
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

    elsif new.type = 'FORCE_TRANSFER' then
      -- (0023) 주인이 가진 사람을 바로잡았고 바로 보낼 차례가 됨 → 새로 가진 사람에게 "○○가 신청했어요"
      select b.pass_to_id into v_pass_to from public.books b
      where b.id = new.book_id and b.status = 'READY_TO_PASS' and b.holder_id = new.to_id;
      if v_pass_to is not null then
        v_rcpt   := v_rcpt   || new.to_id;
        v_kind   := v_kind   || 'book_requested'::public.push_kind;
        v_params := v_params || jsonb_build_object(
          'to', (select display_name from public.members where id = v_pass_to),
          'title', v_title, 'book_id', v_ids);
      end if;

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
