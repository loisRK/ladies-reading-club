-- 0025·0026: 리마인드 알림 — books.state_since, book_reminders, send_reminders(), 매일 10시(KST) 크론
-- 설계 docs/superpowers/specs/2026-12-23-reminders-design.md 5장.
-- 시간은 state_since(와 그 기록의 state_since·sent_at)를 과거로 옮겨서 흉내 낸다.
begin;
-- 시드의 시험용 책이 있어도 빈 책 표에서 시작한다 (롤백되는 트랜잭션 안)
truncate public.books restart identity cascade;
select plan(65);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'bori.remind@example.com',   '{"full_name":"보리R"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'momo.remind@example.com',   '{"full_name":"모모R"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'dubu.remind@example.com',   '{"full_name":"두부R"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'kong.remind@example.com',   '{"full_name":"콩이R"}'),
  ('00000000-0000-0000-0000-0000000000a5', 'bamtol.remind@example.com', '{"full_name":"밤톨R"}');
update public.members set status = 'active' where id in
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2',
   '00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000a4');
-- 밤톨R은 pending 그대로 (비활성)

-- 모르는 닉네임은 예외 (null로 조용히 넘어가지 않게)
create function pg_temp.uid(p_nick text) returns uuid language plpgsql as $$
begin
  case p_nick
    when '보리R' then return '00000000-0000-0000-0000-0000000000a1';
    when '모모R' then return '00000000-0000-0000-0000-0000000000a2';
    when '두부R' then return '00000000-0000-0000-0000-0000000000a3';
    when '콩이R' then return '00000000-0000-0000-0000-0000000000a4';
    when '밤톨R' then return '00000000-0000-0000-0000-0000000000a5';
    else raise exception 'unknown test nickname: %', p_nick;
  end case;
end $$;

-- 책 하나 (직접 넣음 — 이벤트·알림 없음)
create function pg_temp.book(p_title text, p_status public.book_status,
                             p_owner text, p_holder text, p_pass_to text) returns bigint
language sql as $$
  insert into public.books (title, owner_id, holder_id, status, pass_to_id, created_by)
  values (p_title, pg_temp.uid(p_owner), pg_temp.uid(p_holder), p_status,
          case when p_pass_to is null then null else pg_temp.uid(p_pass_to) end, pg_temp.uid(p_owner))
  returning id $$;

-- 상태가 시작된 지 p_days 일 된 것으로 (기록은 건드리지 않음)
create function pg_temp.age(p_book bigint, p_days int) returns void language sql as $$
  update public.books set state_since = now() - make_interval(days => p_days) where id = p_book $$;

-- 시간이 p_days 일 흐른 것으로: 책의 state_since 와 지금 상태의 리마인드 기록(state_since·sent_at)을 함께 옮김
create function pg_temp.pass(p_book bigint, p_days int) returns void language plpgsql as $$
begin
  update public.book_reminders r
     set state_since = r.state_since - make_interval(days => p_days),
         sent_at     = r.sent_at     - make_interval(days => p_days)
   where r.book_id = p_book
     and r.state_since = (select state_since from public.books where id = p_book);
  update public.books set state_since = state_since - make_interval(days => p_days) where id = p_book;
end $$;

-- 발신함을 비우고 한 번 실행. 반환값 = send_reminders() 반환값
create function pg_temp.run() returns int language plpgsql as $$
begin
  delete from public.push_outbox;
  return public.send_reminders();
end $$;

-- 발신함 전체를 '이름:종류' 정렬 목록으로
create function pg_temp.got() returns text[] language sql as $$
  select coalesce(array_agg(m.display_name || ':' || o.kind::text order by m.display_name, o.kind::text), '{}')
    from public.push_outbox o join public.members m on m.id = o.recipient_id $$;

create function pg_temp.params() returns jsonb language sql as $$
  select params from public.push_outbox order by id limit 1 $$;

create function pg_temp.stages(p_book bigint) returns text language sql as $$
  select coalesce(string_agg(kind::text || ':' || stage, ',' order by state_since, kind::text, stage), '')
    from public.book_reminders where book_id = p_book $$;

-- ───────── 1~6. state_since 트리거 ─────────
create temp table b0 as select pg_temp.book('기준책', 'AT_HOME', '보리R', '보리R', null) as id;
select is((select state_since from public.books where id = (select id from b0)), now(), '새 책: state_since = now()');
select pg_temp.age((select id from b0), 5);
update public.books set title = '기준책 2' where id = (select id from b0);
select is((select state_since from public.books where id = (select id from b0)), now() - interval '5 days',
          '제목만 바꾸면 state_since 그대로');
update public.books set status = 'READY_TO_PASS', pass_to_id = pg_temp.uid('모모R') where id = (select id from b0);
select is((select state_since from public.books where id = (select id from b0)), now(), 'status 바뀌면 now()');
select pg_temp.age((select id from b0), 5);
update public.books set pass_to_id = pg_temp.uid('두부R') where id = (select id from b0);
select is((select state_since from public.books where id = (select id from b0)), now(), 'pass_to 만 바뀌어도 now()');
select pg_temp.age((select id from b0), 5);
update public.books set holder_id = pg_temp.uid('콩이R') where id = (select id from b0);
select is((select state_since from public.books where id = (select id from b0)), now(), 'holder 만 바뀌어도 now()');
select col_not_null('public', 'books', 'state_since', 'state_since not null');
delete from public.books where id = (select id from b0);

-- ───────── 7~25. R1 보낼 차례 (READY_TO_PASS) → 보유자에게 remind_send, 3일째·7일째 ─────────
create temp table b1 as select pg_temp.book('고래', 'READY_TO_PASS', '보리R', '보리R', '모모R') as id;
select pg_temp.age((select id from b1), 2);
select is(pg_temp.run(), 0, 'R1 2일째 → 0건');
select is(pg_temp.got(), '{}'::text[], 'R1 2일째 → 발신함 비어 있음');

select pg_temp.pass((select id from b1), 1);  -- 3일째
select is(pg_temp.run(), 1, 'R1 3일째 → 1건 반환');
select is(pg_temp.got(), array['보리R:remind_send'], 'R1 3일째 → 보유자에게 remind_send');
select is(pg_temp.params(), jsonb_build_object('to', '모모R', 'title', '고래', 'book_id', (select id from b1)::text),
          'R1 params: to = 받을 사람 이름, title, book_id(문자열)');
select is((select recipient_id from public.book_reminders where book_id = (select id from b1) and stage = 1),
          pg_temp.uid('보리R'), 'R1 기록: recipient = 보유자');
select is(pg_temp.run(), 0, 'R1 같은 날 다시 실행 → 0건');

select pg_temp.pass((select id from b1), 4);  -- 7일째
select is(pg_temp.run(), 1, 'R1 7일째 → 2번째 1건');
select is(pg_temp.got(), array['보리R:remind_send'], 'R1 7일째 → 보유자에게 remind_send');
select is(pg_temp.stages((select id from b1)), 'remind_send:1,remind_send:2', 'R1 기록: 1·2번째');
select is(pg_temp.run(), 0, 'R1 7일째 다시 실행 → 0건');
select pg_temp.pass((select id from b1), 3);  -- 10일째
select is(pg_temp.run(), 0, 'R1 10일째 → 0건 (최대 2번)');

-- 받는 사람이 바뀌면 처음부터 다시 셈
update public.books set pass_to_id = pg_temp.uid('두부R') where id = (select id from b1);
select pg_temp.age((select id from b1), 3);
select is(pg_temp.run(), 1, '받는 사람 바뀐 뒤 3일째 → 새 1번째 1건');
select is(pg_temp.params() ->> 'to', '두부R', '새 1번째: to = 새 받을 사람');

-- 보낸 뒤(IN_TRANSIT) 3일째 → 받을 사람에게 remind_receive, remind_send 는 더 안 감
update public.books set status = 'IN_TRANSIT' where id = (select id from b1);
select pg_temp.age((select id from b1), 3);
select is(pg_temp.run(), 1, 'R3 IN_TRANSIT 3일째 → 1건');
select is(pg_temp.got(), array['두부R:remind_receive'], 'R3 → 받을 사람에게 remind_receive (remind_send 없음)');
select is(pg_temp.params(), jsonb_build_object('title', '고래', 'book_id', (select id from b1)::text),
          'R3 params: title, book_id');
select pg_temp.pass((select id from b1), 4);  -- 7일째
select is(pg_temp.run(), 1, 'R3 7일째 → 2번째 1건');
select is(pg_temp.run(), 0, 'R3 7일째 다시 실행 → 0건');
delete from public.books where id = (select id from b1);

-- ───────── 26~28. R1 반납 (RETURNING) → remind_return ─────────
create temp table b2 as select pg_temp.book('빛의 과거', 'RETURNING', '모모R', '보리R', '모모R') as id;
select pg_temp.age((select id from b2), 3);
select is(pg_temp.run(), 1, 'RETURNING 3일째 → 1건');
select is(pg_temp.got(), array['보리R:remind_return'], 'RETURNING → 보유자에게 remind_return');
select is(pg_temp.params(), jsonb_build_object('to', '모모R', 'title', '빛의 과거', 'book_id', (select id from b2)::text),
          'remind_return params: to = 주인 이름');
delete from public.books where id = (select id from b2);

-- ───────── 29~38. R2 읽는 중 (READING) + 기다리는 사람 → 보유자에게 remind_reading, 21일째·28일째 ─────────
create temp table b3 as select pg_temp.book('작별하지 않는다', 'READING', '콩이R', '보리R', null) as id;
select pg_temp.age((select id from b3), 20);
insert into public.requests (book_id, member_id) values ((select id from b3), pg_temp.uid('모모R'));
select is(pg_temp.run(), 0, 'R2 20일째 (신청 있음) → 0건');
delete from public.requests where book_id = (select id from b3);
select pg_temp.age((select id from b3), 21);
select is(pg_temp.run(), 0, 'R2 21일째 + 신청 0 → 0건');
select is(pg_temp.stages((select id from b3)), '', 'R2 신청 0 → 기록도 없음');
-- 보유자 본인 신청 행은 세지 않음, 주인(콩이R)이 줄 선 것은 셈
insert into public.requests (book_id, member_id) values
  ((select id from b3), pg_temp.uid('모모R')),
  ((select id from b3), pg_temp.uid('콩이R')),
  ((select id from b3), pg_temp.uid('보리R'));
select is(pg_temp.run(), 1, 'R2 21일째 + 신청 2 → 1건');
select is(pg_temp.got(), array['보리R:remind_reading'], 'R2 → 보유자에게 remind_reading');
select is(pg_temp.params(), jsonb_build_object('title', '작별하지 않는다', 'book_id', (select id from b3)::text, 'n', '2'),
          'R2 params: n = 보유자 아닌 신청 수(문자열)');
select pg_temp.pass((select id from b3), 7);  -- 28일째
delete from public.requests where book_id = (select id from b3);
select is(pg_temp.run(), 0, 'R2 28일째 + 신청 모두 취소 → 0건');
insert into public.requests (book_id, member_id) values ((select id from b3), pg_temp.uid('두부R'));
select is(pg_temp.run(), 1, 'R2 28일째 + 신청 있음 → 1건');
select is(pg_temp.stages((select id from b3)), 'remind_reading:1,remind_reading:2', 'R2 기록: 1·2번째');
select is(pg_temp.params() ->> 'n', '1', 'R2 2번째 n = 지금 기다리는 수');
delete from public.books where id = (select id from b3);

-- ───────── 39~43. 늦은 1번째: 2번째는 다음 실행 이후 ─────────
create temp table b4 as select pg_temp.book('소년이 온다', 'READY_TO_PASS', '두부R', '두부R', '콩이R') as id;
select pg_temp.age((select id from b4), 8);
select is(pg_temp.run(), 1, '8일째인데 기록 없음 → 1건');
select is(pg_temp.stages((select id from b4)), 'remind_send:1', '그 실행에선 1번째만 (책 하나당 최대 1개)');
select is(pg_temp.run(), 0, '같은 날(같은 실행 시각) 다시 → 2번째 없음');
update public.book_reminders set sent_at = sent_at - interval '1 day' where book_id = (select id from b4);
select is(pg_temp.run(), 1, '다음 실행 → 2번째 1건');
select is(pg_temp.stages((select id from b4)), 'remind_send:1,remind_send:2', '늦은 경우도 기록 1·2번째');
delete from public.books where id = (select id from b4);

-- ───────── 같은 KST 날짜에 수동으로 다시 실행해도 2번째는 안 나감 ─────────
create temp table b9 as select pg_temp.book('같은 날 두 번', 'READY_TO_PASS', '두부R', '두부R', '콩이R') as id;
select pg_temp.age((select id from b9), 8);
select is(pg_temp.run(), 1, '같은 날: 8일째 1번째 1건');
-- 1번째가 오늘(KST) 0시에 나간 것으로: 이번 실행보다 먼저지만 같은 KST 날짜
update public.book_reminders
   set sent_at = date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'
 where book_id = (select id from b9);
select is(pg_temp.run(), 0, '같은 KST 날짜에 다시 실행 → 2번째 안 나감');
select is(pg_temp.stages((select id from b9)), 'remind_send:1', '같은 날: 기록은 1번째뿐');
-- 1번째가 전날(KST) 마지막 순간에 나간 것으로 → 이제 2번째
update public.book_reminders
   set sent_at = (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul') - interval '1 minute'
 where book_id = (select id from b9);
select is(pg_temp.run(), 1, '1번째가 전날(KST)이면 2번째 1건');
delete from public.books where id = (select id from b9);

-- ───────── R2: 기다리는 사람은 활성 멤버만 ─────────
create temp table b10 as select pg_temp.book('활성만 셈', 'READING', '콩이R', '보리R', null) as id;
select pg_temp.age((select id from b10), 21);
insert into public.requests (book_id, member_id) values ((select id from b10), pg_temp.uid('밤톨R'));  -- 밤톨R 은 비활성
select is(pg_temp.run(), 0, 'R2 신청이 비활성 멤버뿐 → 0건');
insert into public.requests (book_id, member_id) values ((select id from b10), pg_temp.uid('모모R'));
select is(pg_temp.run(), 1, 'R2 활성 1 + 비활성 1 → 1건');
select is(pg_temp.params() ->> 'n', '1', 'R2 n = 활성 멤버 신청만');
delete from public.books where id = (select id from b10);

-- ───────── 44~46. 비활성 멤버·ARCHIVED 제외 ─────────
create temp table b5 as select pg_temp.book('비활성 받을 사람', 'IN_TRANSIT', '보리R', '보리R', '밤톨R') as id;
create temp table b6 as select pg_temp.book('비활성 보유자', 'READY_TO_PASS', '밤톨R', '밤톨R', '모모R') as id;
create temp table b7 as select pg_temp.book('비활성에게 보낼 차례', 'READY_TO_PASS', '보리R', '보리R', '밤톨R') as id;
create temp table b8 as select pg_temp.book('숨김', 'ARCHIVED', '보리R', '보리R', null) as id;
update public.books set state_since = now() - interval '30 days';
select is(pg_temp.run(), 0, '받는 사람 비활성 / 받을 사람 비활성 / ARCHIVED → 0건');
select is((select count(*)::int from public.book_reminders), 0, '보내지 않은 건 기록도 없음');
update public.members set status = 'active' where id = pg_temp.uid('밤톨R');
select is(pg_temp.run(), 3, '활성이 되면 그다음 실행에 3권 모두 (ARCHIVED 는 여전히 제외)');
delete from public.books;

-- ───────── 47~49. 여러 권: 반환값 = 넣은 수 ─────────
select pg_temp.book('여러권1', 'READY_TO_PASS', '보리R', '보리R', '모모R');
select pg_temp.book('여러권2', 'IN_TRANSIT', '모모R', '모모R', '두부R');
select pg_temp.book('여러권3', 'AT_HOME', '콩이R', '콩이R', null);
update public.books set state_since = now() - interval '3 days';
select is(pg_temp.run(), 2, '여러 권: 반환 2');
select is((select count(*)::int from public.push_outbox), 2, '여러 권: 발신함 2행 (반환값과 같음)');
select is(pg_temp.got(), array['두부R:remind_receive', '보리R:remind_send'], '여러 권: 각자 맞는 사람·종류');

-- ───────── 50~55. 권한 ─────────
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$select public.send_reminders()$$, '42501', null, 'authenticated 는 send_reminders 불가');
select throws_ok($$select * from public.book_reminders$$, '42501', null, 'authenticated 는 book_reminders 못 읽음');
reset role;
set local role anon;
select throws_ok($$select public.send_reminders()$$, '42501', null, 'anon 은 send_reminders 불가');
select throws_ok($$select * from public.book_reminders$$, '42501', null, 'anon 은 book_reminders 못 읽음');
reset role;
set local role service_role;
select lives_ok($$select public.send_reminders()$$, 'service_role 은 실행 가능');
reset role;
select ok((select relrowsecurity from pg_class where oid = 'public.book_reminders'::regclass), 'book_reminders RLS 켜짐');

-- ───────── 56~58. 크론 ─────────
select is((select schedule from cron.job where jobname = 'reminders-daily'), '0 1 * * *',
          'cron reminders-daily: 매일 01:00 UTC (10:00 KST)');
select is((select command from cron.job where jobname = 'reminders-daily'), 'select public.send_reminders()',
          'cron reminders-daily: send_reminders 실행');
select is((select count(*)::int from cron.job where jobname = 'reminders-daily'), 1, 'cron reminders-daily 한 개');

select * from finish();
rollback;
