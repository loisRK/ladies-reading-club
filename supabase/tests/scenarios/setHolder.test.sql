-- 생성 파일: 직접 고치지 마세요.
-- 원본: apps/web/src/domain/scenarios/book-transitions.json
-- 다시 만들기: npm run gen:pgtap -- --actions <행동>
begin;
-- 시드(supabase/seed.sql)의 시험용 책이 있어도 빈 책 표에서 시작한다 (롤백되는 트랜잭션 안)
truncate public.books restart identity cascade;

select plan(96);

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


-- H-requested-to-reader
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100010, '9784692073588', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100010, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100010, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.set_book_holder(100010, '00000000-0000-0000-0000-00000000b002'::uuid, true)$$, 'H-requested-to-reader: 성공');
reset role;
select is(pg_temp.status(100010), 'READY_TO_PASS', 'H-requested-to-reader: status');
select is(pg_temp.owner(100010), '보리', 'H-requested-to-reader: owner');
select is(pg_temp.holder(100010), '모모', 'H-requested-to-reader: holder');
select is(pg_temp.pass_to(100010), '두부', 'H-requested-to-reader: passTo');
select is(pg_temp.isbn(100010), '9784692073588', 'H-requested-to-reader: isbn');
select is(pg_temp.queue(100010), array['두부']::text[], 'H-requested-to-reader: queue');
select is(pg_temp.readers(100010), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'H-requested-to-reader: readers');
select is(pg_temp.events(100010), array['FORCE_TRANSFER']::text[], 'H-requested-to-reader: events');

-- H-requested-to-reading
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100020, '9781351392855', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100020, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds'),
  (100020, '00000000-0000-0000-0000-00000000b004', timestamptz '2026-11-01 09:00:00+09' + interval '2 seconds');
insert into public.reads (book_id, member_id, via) values
  (100020, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.set_book_holder(100020, '00000000-0000-0000-0000-00000000b002'::uuid, false)$$, 'H-requested-to-reading: 성공');
reset role;
select is(pg_temp.status(100020), 'READING', 'H-requested-to-reading: status');
select is(pg_temp.owner(100020), '보리', 'H-requested-to-reading: owner');
select is(pg_temp.holder(100020), '모모', 'H-requested-to-reading: holder');
select is(pg_temp.pass_to(100020), null, 'H-requested-to-reading: passTo');
select is(pg_temp.isbn(100020), '9781351392855', 'H-requested-to-reading: isbn');
select is(pg_temp.queue(100020), array['두부', '콩이']::text[], 'H-requested-to-reading: queue');
select is(pg_temp.readers(100020), array['보리:CIRCULATION']::text[], 'H-requested-to-reading: readers');
select is(pg_temp.events(100020), array['FORCE_TRANSFER']::text[], 'H-requested-to-reading: events');

-- H-home-to-done-no-queue
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100030, '9788532436249', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'AT_HOME', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100030, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.set_book_holder(100030, '00000000-0000-0000-0000-00000000b002'::uuid, true)$$, 'H-home-to-done-no-queue: 성공');
reset role;
select is(pg_temp.status(100030), 'HOLDING', 'H-home-to-done-no-queue: status');
select is(pg_temp.owner(100030), '보리', 'H-home-to-done-no-queue: owner');
select is(pg_temp.holder(100030), '모모', 'H-home-to-done-no-queue: holder');
select is(pg_temp.pass_to(100030), null, 'H-home-to-done-no-queue: passTo');
select is(pg_temp.isbn(100030), '9788532436249', 'H-home-to-done-no-queue: isbn');
select is(pg_temp.queue(100030), '{}'::text[], 'H-home-to-done-no-queue: queue');
select is(pg_temp.readers(100030), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'H-home-to-done-no-queue: readers');
select is(pg_temp.events(100030), array['FORCE_TRANSFER']::text[], 'H-home-to-done-no-queue: events');

-- H-back-to-owner
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100040, '9784812156712', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'HOLDING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100040, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100040, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.set_book_holder(100040, '00000000-0000-0000-0000-00000000b001'::uuid, true)$$, 'H-back-to-owner: 성공');
reset role;
select is(pg_temp.status(100040), 'AT_HOME', 'H-back-to-owner: status');
select is(pg_temp.owner(100040), '보리', 'H-back-to-owner: owner');
select is(pg_temp.holder(100040), '보리', 'H-back-to-owner: holder');
select is(pg_temp.pass_to(100040), null, 'H-back-to-owner: passTo');
select is(pg_temp.isbn(100040), '9784812156712', 'H-back-to-owner: isbn');
select is(pg_temp.queue(100040), '{}'::text[], 'H-back-to-owner: queue');
select is(pg_temp.readers(100040), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'H-back-to-owner: readers');
select is(pg_temp.events(100040), array['FORCE_TRANSFER']::text[], 'H-back-to-owner: events');

-- H-queued-member-gets-it
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100050, '9787823851837', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100050, '00000000-0000-0000-0000-00000000b002', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds'),
  (100050, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '2 seconds');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.set_book_holder(100050, '00000000-0000-0000-0000-00000000b002'::uuid, false)$$, 'H-queued-member-gets-it: 성공');
reset role;
select is(pg_temp.status(100050), 'READING', 'H-queued-member-gets-it: status');
select is(pg_temp.owner(100050), '보리', 'H-queued-member-gets-it: owner');
select is(pg_temp.holder(100050), '모모', 'H-queued-member-gets-it: holder');
select is(pg_temp.pass_to(100050), null, 'H-queued-member-gets-it: passTo');
select is(pg_temp.isbn(100050), '9787823851837', 'H-queued-member-gets-it: isbn');
select is(pg_temp.queue(100050), array['두부']::text[], 'H-queued-member-gets-it: queue');
select is(pg_temp.readers(100050), '{}'::text[], 'H-queued-member-gets-it: readers');
select is(pg_temp.events(100050), array['FORCE_TRANSFER']::text[], 'H-queued-member-gets-it: events');

-- H-already-read-counts-done
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100060, '9784101569011', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100060, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100060, '00000000-0000-0000-0000-00000000b004', 'SEPARATE');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.set_book_holder(100060, '00000000-0000-0000-0000-00000000b004'::uuid, false)$$, 'H-already-read-counts-done: 성공');
reset role;
select is(pg_temp.status(100060), 'READY_TO_PASS', 'H-already-read-counts-done: status');
select is(pg_temp.owner(100060), '보리', 'H-already-read-counts-done: owner');
select is(pg_temp.holder(100060), '콩이', 'H-already-read-counts-done: holder');
select is(pg_temp.pass_to(100060), '두부', 'H-already-read-counts-done: passTo');
select is(pg_temp.isbn(100060), '9784101569011', 'H-already-read-counts-done: isbn');
select is(pg_temp.queue(100060), array['두부']::text[], 'H-already-read-counts-done: queue');
select is(pg_temp.readers(100060), array['콩이:SEPARATE']::text[], 'H-already-read-counts-done: readers');
select is(pg_temp.events(100060), array['FORCE_TRANSFER']::text[], 'H-already-read-counts-done: events');

-- deny-holder-notOwner
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100070, '9783432512056', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'AT_HOME', null, '00000000-0000-0000-0000-00000000b001');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b002","role":"authenticated"}';
select throws_ok($$select public.set_book_holder(100070, '00000000-0000-0000-0000-00000000b002'::uuid, true)$$, 'P0001', 'error.notOwner', 'deny-holder-notOwner: error.notOwner');
reset role;
select is(pg_temp.status(100070), 'AT_HOME', 'deny-holder-notOwner 그대로: status');
select is(pg_temp.holder(100070), '보리', 'deny-holder-notOwner 그대로: holder');
select is(pg_temp.pass_to(100070), null, 'deny-holder-notOwner 그대로: passTo');
select is(pg_temp.queue(100070), '{}'::text[], 'deny-holder-notOwner 그대로: queue');
select is(pg_temp.readers(100070), '{}'::text[], 'deny-holder-notOwner 그대로: readers');
select is(pg_temp.events(100070), '{}'::text[], 'deny-holder-notOwner 그대로: events');

-- deny-holder-in-transit
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100080, '9785213454501', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'IN_TRANSIT', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100080, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100080, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select throws_ok($$select public.set_book_holder(100080, '00000000-0000-0000-0000-00000000b004'::uuid, true)$$, 'P0001', 'error.badState', 'deny-holder-in-transit: error.badState');
reset role;
select is(pg_temp.status(100080), 'IN_TRANSIT', 'deny-holder-in-transit 그대로: status');
select is(pg_temp.holder(100080), '모모', 'deny-holder-in-transit 그대로: holder');
select is(pg_temp.pass_to(100080), '두부', 'deny-holder-in-transit 그대로: passTo');
select is(pg_temp.queue(100080), array['두부']::text[], 'deny-holder-in-transit 그대로: queue');
select is(pg_temp.readers(100080), array['모모:CIRCULATION']::text[], 'deny-holder-in-transit 그대로: readers');
select is(pg_temp.events(100080), '{}'::text[], 'deny-holder-in-transit 그대로: events');

-- deny-holder-returning
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100090, '9782937911505', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'RETURNING', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100090, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select throws_ok($$select public.set_book_holder(100090, '00000000-0000-0000-0000-00000000b004'::uuid, true)$$, 'P0001', 'error.badState', 'deny-holder-returning: error.badState');
reset role;
select is(pg_temp.status(100090), 'RETURNING', 'deny-holder-returning 그대로: status');
select is(pg_temp.holder(100090), '모모', 'deny-holder-returning 그대로: holder');
select is(pg_temp.pass_to(100090), '보리', 'deny-holder-returning 그대로: passTo');
select is(pg_temp.queue(100090), '{}'::text[], 'deny-holder-returning 그대로: queue');
select is(pg_temp.readers(100090), array['모모:CIRCULATION']::text[], 'deny-holder-returning 그대로: readers');
select is(pg_temp.events(100090), '{}'::text[], 'deny-holder-returning 그대로: events');

-- deny-holder-is-passTo
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100100, '9787371708098', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100100, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100100, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select throws_ok($$select public.set_book_holder(100100, '00000000-0000-0000-0000-00000000b003'::uuid, true)$$, 'P0001', 'error.badState', 'deny-holder-is-passTo: error.badState');
reset role;
select is(pg_temp.status(100100), 'READY_TO_PASS', 'deny-holder-is-passTo 그대로: status');
select is(pg_temp.holder(100100), '보리', 'deny-holder-is-passTo 그대로: holder');
select is(pg_temp.pass_to(100100), '두부', 'deny-holder-is-passTo 그대로: passTo');
select is(pg_temp.queue(100100), array['두부']::text[], 'deny-holder-is-passTo 그대로: queue');
select is(pg_temp.readers(100100), array['보리:CIRCULATION']::text[], 'deny-holder-is-passTo 그대로: readers');
select is(pg_temp.events(100100), '{}'::text[], 'deny-holder-is-passTo 그대로: events');

-- deny-holder-pending
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100110, '9782582219254', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'AT_HOME', null, '00000000-0000-0000-0000-00000000b001');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select throws_ok($$select public.set_book_holder(100110, '00000000-0000-0000-0000-00000000b005'::uuid, true)$$, 'P0001', 'error.badHolder', 'deny-holder-pending: error.badHolder');
reset role;
select is(pg_temp.status(100110), 'AT_HOME', 'deny-holder-pending 그대로: status');
select is(pg_temp.holder(100110), '보리', 'deny-holder-pending 그대로: holder');
select is(pg_temp.pass_to(100110), null, 'deny-holder-pending 그대로: passTo');
select is(pg_temp.queue(100110), '{}'::text[], 'deny-holder-pending 그대로: queue');
select is(pg_temp.readers(100110), '{}'::text[], 'deny-holder-pending 그대로: readers');
select is(pg_temp.events(100110), '{}'::text[], 'deny-holder-pending 그대로: events');

-- deny-holder-archived
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100120, '9786233243400', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'ARCHIVED', null, '00000000-0000-0000-0000-00000000b001');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select throws_ok($$select public.set_book_holder(100120, '00000000-0000-0000-0000-00000000b002'::uuid, true)$$, 'P0001', 'error.archived', 'deny-holder-archived: error.archived');
reset role;
select is(pg_temp.status(100120), 'ARCHIVED', 'deny-holder-archived 그대로: status');
select is(pg_temp.holder(100120), '보리', 'deny-holder-archived 그대로: holder');
select is(pg_temp.pass_to(100120), null, 'deny-holder-archived 그대로: passTo');
select is(pg_temp.queue(100120), '{}'::text[], 'deny-holder-archived 그대로: queue');
select is(pg_temp.readers(100120), '{}'::text[], 'deny-holder-archived 그대로: readers');
select is(pg_temp.events(100120), '{}'::text[], 'deny-holder-archived 그대로: events');

select * from finish();
rollback;
