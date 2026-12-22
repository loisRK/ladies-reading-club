-- 생성 파일: 직접 고치지 마세요.
-- 원본: apps/web/src/domain/scenarios/book-transitions.json
-- 다시 만들기: npm run gen:pgtap -- --actions <행동>
begin;
-- 시드(supabase/seed.sql)의 시험용 책이 있어도 빈 책 표에서 시작한다 (롤백되는 트랜잭션 안)
truncate public.books restart identity cascade;

select plan(103);

-- 검사용 임시 함수 (postgres 권한으로 읽음)
create function pg_temp.nick(p uuid) returns text language sql stable as
  $f$ select display_name from public.members where id = p $f$;
create function pg_temp.status(b bigint) returns text language sql stable as
  $f$ select status::text from public.books where id = b $f$;
create function pg_temp.owner(b bigint) returns text language sql stable as
  $f$ select pg_temp.nick(owner_id) from public.books where id = b $f$;
create function pg_temp.holder(b bigint) returns text language sql stable as
  $f$ select pg_temp.nick(holder_id) from public.books where id = b $f$;
create function pg_temp.pass_to(b bigint) returns text language sql stable as
  $f$ select pg_temp.nick(pass_to_id) from public.books where id = b $f$;
create function pg_temp.isbn(b bigint) returns text language sql stable as
  $f$ select isbn from public.books where id = b $f$;
create function pg_temp.queue(b bigint) returns text[] language sql stable as
  $f$ select coalesce(array_agg(pg_temp.nick(member_id) order by priority, requested_at), '{}')
      from public.requests where book_id = b $f$;
create function pg_temp.readers(b bigint) returns text[] language sql stable as
  $f$ select coalesce(array_agg(pg_temp.nick(member_id) || ':' || via order by member_id), '{}')
      from public.reads where book_id = b $f$;
create function pg_temp.events(b bigint) returns text[] language sql stable as
  $f$ select coalesce(array_agg(type order by id), '{}') from public.events where book_id = b $f$;

-- 멤버: 가입 트리거가 members(pending)를 만들고, active만 올린다
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000b001', 'scenario-b001@example.com', '{"full_name":"보리"}'),
  ('00000000-0000-0000-0000-00000000b002', 'scenario-b002@example.com', '{"full_name":"모모"}'),
  ('00000000-0000-0000-0000-00000000b003', 'scenario-b003@example.com', '{"full_name":"두부"}'),
  ('00000000-0000-0000-0000-00000000b004', 'scenario-b004@example.com', '{"full_name":"콩이"}'),
  ('00000000-0000-0000-0000-00000000b005', 'scenario-b005@example.com', '{"full_name":"밤톨"}');
update public.members set status = 'active' where id in ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b004');


-- T6-then-T12
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100010, '9783537228703', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'RETURNING', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100010, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.mark_received(array[100010]::bigint[])$$, 'T6-then-T12: 성공');
reset role;
select is(pg_temp.status(100010), 'AT_HOME', 'T6-then-T12: status');
select is(pg_temp.holder(100010), '보리', 'T6-then-T12: holder');
select is(pg_temp.pass_to(100010), null, 'T6-then-T12: passTo');
select is(pg_temp.queue(100010), '{}'::text[], 'T6-then-T12: queue');
select is(pg_temp.readers(100010), array['모모:CIRCULATION']::text[], 'T6-then-T12: readers');
select is(pg_temp.events(100010), array['RECEIVE']::text[], 'T6-then-T12: events');

-- T12
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100020, '9784055417973', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'RETURNING', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100020, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100020, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.mark_received(array[100020]::bigint[])$$, 'T12: 성공');
reset role;
select is(pg_temp.status(100020), 'AT_HOME', 'T12: status');
select is(pg_temp.holder(100020), '보리', 'T12: holder');
select is(pg_temp.pass_to(100020), null, 'T12: passTo');
select is(pg_temp.queue(100020), '{}'::text[], 'T12: queue');
select is(pg_temp.readers(100020), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'T12: readers');
select is(pg_temp.events(100020), array['RECEIVE']::text[], 'T12: events');

-- T12-owner-unread
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100030, '9780508077419', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100030, '00000000-0000-0000-0000-00000000b001', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds'),
  (100030, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '2 seconds');
insert into public.reads (book_id, member_id, via) values
  (100030, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.mark_received(array[100030]::bigint[])$$, 'T12-owner-unread: 성공');
reset role;
select is(pg_temp.status(100030), 'READING', 'T12-owner-unread: status');
select is(pg_temp.holder(100030), '보리', 'T12-owner-unread: holder');
select is(pg_temp.pass_to(100030), null, 'T12-owner-unread: passTo');
select is(pg_temp.queue(100030), array['두부']::text[], 'T12-owner-unread: queue');
select is(pg_temp.readers(100030), array['모모:CIRCULATION']::text[], 'T12-owner-unread: readers');
select is(pg_temp.events(100030), array['RECEIVE']::text[], 'T12-owner-unread: events');

-- T12-owner-requested
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100040, '9789327952244', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100040, '00000000-0000-0000-0000-00000000b001', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100040, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.mark_received(array[100040]::bigint[])$$, 'T12-owner-requested: 성공');
reset role;
select is(pg_temp.status(100040), 'READING', 'T12-owner-requested: status');
select is(pg_temp.holder(100040), '보리', 'T12-owner-requested: holder');
select is(pg_temp.pass_to(100040), null, 'T12-owner-requested: passTo');
select is(pg_temp.queue(100040), '{}'::text[], 'T12-owner-requested: queue');
select is(pg_temp.readers(100040), array['모모:CIRCULATION']::text[], 'T12-owner-requested: readers');
select is(pg_temp.events(100040), array['RECEIVE']::text[], 'T12-owner-requested: events');

-- T13
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100050, '9784387032469', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100050, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds'),
  (100050, '00000000-0000-0000-0000-00000000b004', timestamptz '2026-11-01 09:00:00+09' + interval '2 seconds');
insert into public.reads (book_id, member_id, via) values
  (100050, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100050, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.mark_received(array[100050]::bigint[])$$, 'T13: 성공');
reset role;
select is(pg_temp.status(100050), 'READING', 'T13: status');
select is(pg_temp.holder(100050), '두부', 'T13: holder');
select is(pg_temp.pass_to(100050), null, 'T13: passTo');
select is(pg_temp.queue(100050), array['콩이']::text[], 'T13: queue');
select is(pg_temp.readers(100050), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'T13: readers');
select is(pg_temp.events(100050), array['RECEIVE']::text[], 'T13: events');

-- T13-from-home
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100060, '9786953346987', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100060, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100060, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.mark_received(array[100060]::bigint[])$$, 'T13-from-home: 성공');
reset role;
select is(pg_temp.status(100060), 'READING', 'T13-from-home: status');
select is(pg_temp.holder(100060), '두부', 'T13-from-home: holder');
select is(pg_temp.pass_to(100060), null, 'T13-from-home: passTo');
select is(pg_temp.queue(100060), '{}'::text[], 'T13-from-home: queue');
select is(pg_temp.readers(100060), array['보리:CIRCULATION']::text[], 'T13-from-home: readers');
select is(pg_temp.events(100060), array['RECEIVE']::text[], 'T13-from-home: events');

-- T13-multi
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100070, '9783500948262', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100070, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100070, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100070, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100071, '9780288639101', '가상책', '00000000-0000-0000-0000-00000000b004', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b004');
insert into public.requests (book_id, member_id, requested_at) values
  (100071, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds'),
  (100071, '00000000-0000-0000-0000-00000000b001', timestamptz '2026-11-01 09:00:00+09' + interval '2 seconds');
insert into public.reads (book_id, member_id, via) values
  (100071, '00000000-0000-0000-0000-00000000b004', 'CIRCULATION'),
  (100071, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.mark_received(array[100070, 100071]::bigint[])$$, 'T13-multi: 성공');
reset role;
select is(pg_temp.status(100070), 'READING', 'T13-multi: status');
select is(pg_temp.holder(100070), '두부', 'T13-multi: holder');
select is(pg_temp.pass_to(100070), null, 'T13-multi: passTo');
select is(pg_temp.queue(100070), '{}'::text[], 'T13-multi: queue');
select is(pg_temp.readers(100070), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'T13-multi: readers');
select is(pg_temp.events(100070), array['RECEIVE']::text[], 'T13-multi: events');
select is(pg_temp.status(100071), 'READING', 'T13-multi B: status');
select is(pg_temp.holder(100071), '두부', 'T13-multi B: holder');
select is(pg_temp.pass_to(100071), null, 'T13-multi B: passTo');
select is(pg_temp.queue(100071), array['보리']::text[], 'T13-multi B: queue');
select is(pg_temp.readers(100071), array['모모:CIRCULATION', '콩이:CIRCULATION']::text[], 'T13-multi B: readers');
select is(pg_temp.events(100071), array['RECEIVE']::text[], 'T13-multi B: events');

-- deny-receive-notReceiver
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100080, '9785430881957', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100080, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds'),
  (100080, '00000000-0000-0000-0000-00000000b004', timestamptz '2026-11-01 09:00:00+09' + interval '2 seconds');
insert into public.reads (book_id, member_id, via) values
  (100080, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100080, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b004","role":"authenticated"}';
select throws_ok($$select public.mark_received(array[100080]::bigint[])$$, 'P0001', 'error.notReceiver', 'deny-receive-notReceiver: error.notReceiver');
reset role;
select is(pg_temp.status(100080), 'READY_TO_PASS', 'deny-receive-notReceiver 그대로: status');
select is(pg_temp.holder(100080), '모모', 'deny-receive-notReceiver 그대로: holder');
select is(pg_temp.pass_to(100080), '두부', 'deny-receive-notReceiver 그대로: passTo');
select is(pg_temp.queue(100080), array['두부', '콩이']::text[], 'deny-receive-notReceiver 그대로: queue');
select is(pg_temp.readers(100080), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'deny-receive-notReceiver 그대로: readers');
select is(pg_temp.events(100080), '{}'::text[], 'deny-receive-notReceiver 그대로: events');

-- deny-receive-multi-notReceiver
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100090, '9782218481224', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100090, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100090, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100090, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100091, '9787316908524', '가상책', '00000000-0000-0000-0000-00000000b004', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b004');
insert into public.requests (book_id, member_id, requested_at) values
  (100091, '00000000-0000-0000-0000-00000000b001', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100091, '00000000-0000-0000-0000-00000000b004', 'CIRCULATION'),
  (100091, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select throws_ok($$select public.mark_received(array[100090, 100091]::bigint[])$$, 'P0001', 'error.notReceiver', 'deny-receive-multi-notReceiver: error.notReceiver');
reset role;
select is(pg_temp.status(100090), 'READY_TO_PASS', 'deny-receive-multi-notReceiver 그대로: status');
select is(pg_temp.holder(100090), '모모', 'deny-receive-multi-notReceiver 그대로: holder');
select is(pg_temp.pass_to(100090), '두부', 'deny-receive-multi-notReceiver 그대로: passTo');
select is(pg_temp.queue(100090), array['두부']::text[], 'deny-receive-multi-notReceiver 그대로: queue');
select is(pg_temp.readers(100090), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'deny-receive-multi-notReceiver 그대로: readers');
select is(pg_temp.events(100090), '{}'::text[], 'deny-receive-multi-notReceiver 그대로: events');
select is(pg_temp.status(100091), 'READY_TO_PASS', 'deny-receive-multi-notReceiver 그대로 B: status');
select is(pg_temp.holder(100091), '모모', 'deny-receive-multi-notReceiver 그대로 B: holder');
select is(pg_temp.pass_to(100091), '보리', 'deny-receive-multi-notReceiver 그대로 B: passTo');
select is(pg_temp.queue(100091), array['보리']::text[], 'deny-receive-multi-notReceiver 그대로 B: queue');
select is(pg_temp.readers(100091), array['모모:CIRCULATION', '콩이:CIRCULATION']::text[], 'deny-receive-multi-notReceiver 그대로 B: readers');
select is(pg_temp.events(100091), '{}'::text[], 'deny-receive-multi-notReceiver 그대로 B: events');

-- deny-pending-receive
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100100, '9782987963962', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100100, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100100, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100100, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b005","role":"authenticated"}';
select throws_ok($$select public.mark_received(array[100100]::bigint[])$$, 'P0001', 'error.notActiveMember', 'deny-pending-receive: error.notActiveMember');
reset role;
select is(pg_temp.status(100100), 'READY_TO_PASS', 'deny-pending-receive 그대로: status');
select is(pg_temp.holder(100100), '모모', 'deny-pending-receive 그대로: holder');
select is(pg_temp.pass_to(100100), '두부', 'deny-pending-receive 그대로: passTo');
select is(pg_temp.queue(100100), array['두부']::text[], 'deny-pending-receive 그대로: queue');
select is(pg_temp.readers(100100), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'deny-pending-receive 그대로: readers');
select is(pg_temp.events(100100), '{}'::text[], 'deny-pending-receive 그대로: events');

-- T11-then-T13
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100110, '9787095466451', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'IN_TRANSIT', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100110, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds'),
  (100110, '00000000-0000-0000-0000-00000000b004', timestamptz '2026-11-01 09:00:00+09' + interval '2 seconds');
insert into public.reads (book_id, member_id, via) values
  (100110, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100110, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.mark_received(array[100110]::bigint[])$$, 'T11-then-T13: 성공');
reset role;
select is(pg_temp.status(100110), 'READING', 'T11-then-T13: status');
select is(pg_temp.holder(100110), '두부', 'T11-then-T13: holder');
select is(pg_temp.pass_to(100110), null, 'T11-then-T13: passTo');
select is(pg_temp.queue(100110), array['콩이']::text[], 'T11-then-T13: queue');
select is(pg_temp.readers(100110), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'T11-then-T13: readers');
select is(pg_temp.events(100110), array['RECEIVE']::text[], 'T11-then-T13: events');

-- T11-return-then-T12
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100120, '9781963043380', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'IN_TRANSIT', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100120, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.mark_received(array[100120]::bigint[])$$, 'T11-return-then-T12: 성공');
reset role;
select is(pg_temp.status(100120), 'AT_HOME', 'T11-return-then-T12: status');
select is(pg_temp.holder(100120), '보리', 'T11-return-then-T12: holder');
select is(pg_temp.pass_to(100120), null, 'T11-return-then-T12: passTo');
select is(pg_temp.queue(100120), '{}'::text[], 'T11-return-then-T12: queue');
select is(pg_temp.readers(100120), array['모모:CIRCULATION']::text[], 'T11-return-then-T12: readers');
select is(pg_temp.events(100120), array['RECEIVE']::text[], 'T11-return-then-T12: events');

-- T12b-return-with-queue
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100130, '9782581234132', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'IN_TRANSIT', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100130, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100130, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100130, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.mark_received(array[100130]::bigint[])$$, 'T12b-return-with-queue: 성공');
reset role;
select is(pg_temp.status(100130), 'READY_TO_PASS', 'T12b-return-with-queue: status');
select is(pg_temp.holder(100130), '보리', 'T12b-return-with-queue: holder');
select is(pg_temp.pass_to(100130), '두부', 'T12b-return-with-queue: passTo');
select is(pg_temp.queue(100130), array['두부']::text[], 'T12b-return-with-queue: queue');
select is(pg_temp.readers(100130), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'T12b-return-with-queue: readers');
select is(pg_temp.events(100130), array['RECEIVE']::text[], 'T12b-return-with-queue: events');

select * from finish();
rollback;
