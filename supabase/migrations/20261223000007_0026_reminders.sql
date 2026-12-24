-- 0026: 리마인드 알림 (설계 docs/superpowers/specs/2026-12-23-reminders-design.md 5장)
-- books.state_since(지금 상태가 시작된 시각)를 기준으로, 매일 10:00 KST 에 send_reminders() 가
-- 멈춰 있는 책을 찾아 기존 발신함(_enqueue_push)에 넣는다. 보낸 단계는 book_reminders 에 남겨 다시 안 보낸다.
--   R1 READY_TO_PASS → 보유자 remind_send   / RETURNING → 보유자 remind_return   3일째·7일째
--   R2 READING + 보유자 아닌 신청 1개 이상 → 보유자 remind_reading                 21일째·28일째
--   R3 IN_TRANSIT → 받을 사람(pass_to) remind_receive                              3일째·7일째
-- 일수는 Asia/Seoul 날짜 차이로 센다 (12-23 에 시작 → 12-26 10시에 3일째).
-- events 에는 남기지 않는다 (상태 변경이 아님).

-- 1. 지금 상태가 시작된 시각. 기존 책은 마지막 상태 기록(EDIT·ARCHIVE 제외), 없으면 등록 시각.
alter table public.books add column state_since timestamptz;
update public.books b
   set state_since = coalesce(
         (select max(e.created_at) from public.events e
           where e.book_id = b.id and e.type not in ('EDIT', 'ARCHIVE')),
         b.created_at);
alter table public.books
  alter column state_since set default now(),
  alter column state_since set not null;

-- status·holder·pass_to 중 하나라도 바뀌면 처음부터 다시 센다 (제목 수정 등은 그대로).
create function public._books_state_since() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.state_since := now();
  return new;
end $$;
revoke execute on function public._books_state_since() from public, anon, authenticated;

create trigger books_state_since
  before update on public.books
  for each row
  when (old.status     is distinct from new.status
     or old.holder_id  is distinct from new.holder_id
     or old.pass_to_id is distinct from new.pass_to_id)
  execute function public._books_state_since();

-- 2. 보낸 리마인드 기록. state_since 가 키에 있어 상태가 바뀌면 새로 센다. 같은 날 두 번 실행돼도 한 번만.
--    받는 사람에게 알림 구독이 없어 발신함에서 skipped 가 돼도 보낸 것으로 친다.
create table public.book_reminders (
  book_id      bigint not null references public.books(id) on delete cascade,
  kind         public.push_kind not null,
  stage        smallint not null check (stage in (1, 2)),
  state_since  timestamptz not null,
  recipient_id uuid not null references public.members(id),
  sent_at      timestamptz not null default now(),
  primary key (book_id, kind, stage, state_since)
);
alter table public.book_reminders enable row level security;  -- 정책 없음: 클라이언트 접근 불가
revoke all on public.book_reminders from anon, authenticated;
grant select on public.book_reminders to service_role;

-- 3. 하루 한 번: 대상 책마다 최대 1개(1번째 또는 2번째)를 발신함에 넣고, 넣은 수를 반환.
--    2번째는 1번째가 오늘(KST)보다 전 날짜에 나갔을 때만 → 늦게 1번째가 나가거나 같은 날 수동으로 또 돌려도 2번째는 다음 날 이후.
--    받는 사람(알림을 받을 사람)이 active 가 아니면 보내지도 기록하지도 않는다.
--    R1 은 받을 사람(pass_to)도 active 일 때만 (나간 멤버에게 보내라고 재촉하지 않음).
create function public.send_reminders() returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_start timestamptz := now();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  r       record;
  v_rows  int;
  v_n     int := 0;
begin
  for r in
    with cand as (
      select b.id, b.title, b.status, b.state_since, b.pass_to_id,
             (case b.status
                when 'READY_TO_PASS' then 'remind_send'
                when 'RETURNING'     then 'remind_return'
                when 'READING'       then 'remind_reading'
                else                      'remind_receive'
              end)::public.push_kind                                         as kind,
             case when b.status = 'IN_TRANSIT' then b.pass_to_id else b.holder_id end as recipient,
             case when b.status = 'READING' then 21 else 3 end                as first_day,
             case when b.status = 'READING' then 28 else 7 end                as second_day,
             v_today - (b.state_since at time zone 'Asia/Seoul')::date        as days,
             (select count(*) from public.requests q
               join public.members qm on qm.id = q.member_id and qm.status = 'active'
               where q.book_id = b.id and q.member_id <> b.holder_id)::int    as waiting
        from public.books b
       where b.status in ('READY_TO_PASS', 'RETURNING', 'READING', 'IN_TRANSIT')
    )
    select c.*,
           case
             when s1.book_id is null then 1
             when (s1.sent_at at time zone 'Asia/Seoul')::date < v_today and s2.book_id is null and c.days >= c.second_day then 2
           end as stage
      from cand c
      join public.members m on m.id = c.recipient and m.status = 'active'
      left join public.book_reminders s1
        on s1.book_id = c.id and s1.kind = c.kind and s1.stage = 1 and s1.state_since = c.state_since
      left join public.book_reminders s2
        on s2.book_id = c.id and s2.kind = c.kind and s2.stage = 2 and s2.state_since = c.state_since
     where c.days >= c.first_day
       and (c.status <> 'READING' or c.waiting > 0)
       and (c.status not in ('READY_TO_PASS', 'RETURNING')
            or exists (select 1 from public.members p where p.id = c.pass_to_id and p.status = 'active'))
     order by c.id
  loop
    continue when r.stage is null;
    begin
      insert into public.book_reminders (book_id, kind, stage, state_since, recipient_id, sent_at)
      values (r.id, r.kind, r.stage, r.state_since, r.recipient, v_start)
      on conflict do nothing;
      get diagnostics v_rows = row_count;
      continue when v_rows = 0;  -- 동시에 돈 다른 실행이 이미 넣음

      perform public._enqueue_push(r.recipient, r.kind,
        case
          when r.kind in ('remind_send', 'remind_return') then jsonb_build_object(
            'to', (select display_name from public.members where id = r.pass_to_id),
            'title', r.title, 'book_id', r.id::text)
          when r.kind = 'remind_reading' then jsonb_build_object(
            'title', r.title, 'book_id', r.id::text, 'n', r.waiting::text)
          else jsonb_build_object('title', r.title, 'book_id', r.id::text)
        end);
      v_n := v_n + 1;
    exception when others then
      raise warning 'reminder failed for book % (%)', r.id, sqlstate;
    end;
  end loop;
  return v_n;
end $$;
revoke execute on function public.send_reminders() from public, anon, authenticated;
grant execute on function public.send_reminders() to service_role;

-- 4. 매일 01:00 UTC = 10:00 KST
select cron.schedule('reminders-daily', '0 1 * * *', 'select public.send_reminders()');
