-- 1단계-3c-2: 책 알림. events AFTER INSERT 트리거 하나에서 발신함(push_outbox)에 넣는다.
-- 책 RPC 본문은 그대로 (Lois 확정 A안). 알림 종류 표는 docs/db-schema.md "책 알림" 절.
-- 받는 사람: 기록을 남긴 본인(actor_id) 제외, active 멤버만, 한 기록에서 같은 사람에게 한 번만.
-- params: 문구에 넣을 이름·제목과 book_id(문자열)만. 배송 정보 등 개인정보 금지.
-- 알림 넣기가 실패해도 원래 트랜잭션(책 버튼)은 성공해야 한다 → 예외를 잡아 경고만 (0012와 같은 방식).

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
       or new.type not in ('FINISH', 'CANCEL', 'REQUEST', 'RECEIVE', 'RECLAIM', 'REGISTER') then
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

    elsif new.type = 'RECLAIM' then
      v_rcpt   := v_rcpt   || new.from_id;
      v_kind   := v_kind   || 'book_reclaim'::public.push_kind;
      v_params := v_params || jsonb_build_object(
        'owner', (select display_name from public.members where id = v_owner),
        'title', v_title, 'book_id', v_ids);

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

drop trigger if exists events_push on public.events;
create trigger events_push
  after insert on public.events
  for each row execute function public._events_push();
