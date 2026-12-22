-- 생성 파일: 직접 고치지 마세요.
-- 원본: apps/web/src/domain/scenarios/book-transitions.json
-- 다시 만들기: npm run gen:pgtap -- --actions <행동>
begin;
-- 시드(supabase/seed.sql)의 시험용 책이 있어도 빈 책 표에서 시작한다 (롤백되는 트랜잭션 안)
truncate public.books restart identity cascade;

select plan(70);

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


-- T14
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100010, '9781283620376', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100010, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds'),
  (100010, '00000000-0000-0000-0000-00000000b004', timestamptz '2026-11-01 09:00:00+09' + interval '2 seconds'),
  (100010, '00000000-0000-0000-0000-00000000b001', timestamptz '2026-11-01 09:00:00+09' + interval '3 seconds');
insert into public.reads (book_id, member_id, via) values
  (100010, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.cancel_request(100010)$$, 'T14: 성공');
reset role;
select is(pg_temp.status(100010), 'READY_TO_PASS', 'T14: status');
select is(pg_temp.holder(100010), '모모', 'T14: holder');
select is(pg_temp.pass_to(100010), '콩이', 'T14: passTo');
select is(pg_temp.queue(100010), array['콩이', '보리']::text[], 'T14: queue');
select is(pg_temp.readers(100010), array['모모:CIRCULATION']::text[], 'T14: readers');
select is(pg_temp.events(100010), array['CANCEL']::text[], 'T14: events');

-- T14-skip-self
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100020, '9785626602683', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100020, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds'),
  (100020, '00000000-0000-0000-0000-00000000b004', timestamptz '2026-11-01 09:00:00+09' + interval '2 seconds');
insert into public.reads (book_id, member_id, via) values
  (100020, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100020, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.cancel_request(100020)$$, 'T14-skip-self: 성공');
reset role;
select is(pg_temp.status(100020), 'READY_TO_PASS', 'T14-skip-self: status');
select is(pg_temp.holder(100020), '모모', 'T14-skip-self: holder');
select is(pg_temp.pass_to(100020), '콩이', 'T14-skip-self: passTo');
select is(pg_temp.queue(100020), array['콩이']::text[], 'T14-skip-self: queue');
select is(pg_temp.readers(100020), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'T14-skip-self: readers');
select is(pg_temp.events(100020), array['CANCEL']::text[], 'T14-skip-self: events');

-- T15
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100030, '9785892454269', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100030, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100030, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100030, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.cancel_request(100030)$$, 'T15: 성공');
reset role;
select is(pg_temp.status(100030), 'HOLDING', 'T15: status');
select is(pg_temp.holder(100030), '모모', 'T15: holder');
select is(pg_temp.pass_to(100030), null, 'T15: passTo');
select is(pg_temp.queue(100030), '{}'::text[], 'T15: queue');
select is(pg_temp.readers(100030), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'T15: readers');
select is(pg_temp.events(100030), array['CANCEL']::text[], 'T15: events');

-- T16
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100040, '9780494721478', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100040, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100040, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.cancel_request(100040)$$, 'T16: 성공');
reset role;
select is(pg_temp.status(100040), 'AT_HOME', 'T16: status');
select is(pg_temp.holder(100040), '보리', 'T16: holder');
select is(pg_temp.pass_to(100040), null, 'T16: passTo');
select is(pg_temp.queue(100040), '{}'::text[], 'T16: queue');
select is(pg_temp.readers(100040), array['보리:CIRCULATION']::text[], 'T16: readers');
select is(pg_temp.events(100040), array['CANCEL']::text[], 'T16: events');

-- T17
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100050, '9789585481153', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100050, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds'),
  (100050, '00000000-0000-0000-0000-00000000b004', timestamptz '2026-11-01 09:00:00+09' + interval '2 seconds');
insert into public.reads (book_id, member_id, via) values
  (100050, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b004","role":"authenticated"}';
select lives_ok($$select public.cancel_request(100050)$$, 'T17: 성공');
reset role;
select is(pg_temp.status(100050), 'READING', 'T17: status');
select is(pg_temp.holder(100050), '모모', 'T17: holder');
select is(pg_temp.pass_to(100050), null, 'T17: passTo');
select is(pg_temp.queue(100050), array['두부']::text[], 'T17: queue');
select is(pg_temp.readers(100050), array['보리:CIRCULATION']::text[], 'T17: readers');
select is(pg_temp.events(100050), array['CANCEL']::text[], 'T17: events');

-- T17-ready-to-pass
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100060, '9785781497121', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100060, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds'),
  (100060, '00000000-0000-0000-0000-00000000b004', timestamptz '2026-11-01 09:00:00+09' + interval '2 seconds');
insert into public.reads (book_id, member_id, via) values
  (100060, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100060, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b004","role":"authenticated"}';
select lives_ok($$select public.cancel_request(100060)$$, 'T17-ready-to-pass: 성공');
reset role;
select is(pg_temp.status(100060), 'READY_TO_PASS', 'T17-ready-to-pass: status');
select is(pg_temp.holder(100060), '모모', 'T17-ready-to-pass: holder');
select is(pg_temp.pass_to(100060), '두부', 'T17-ready-to-pass: passTo');
select is(pg_temp.queue(100060), array['두부']::text[], 'T17-ready-to-pass: queue');
select is(pg_temp.readers(100060), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'T17-ready-to-pass: readers');
select is(pg_temp.events(100060), array['CANCEL']::text[], 'T17-ready-to-pass: events');

-- deny-cancel-notQueued
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100070, '9788681261017', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100070, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100070, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b004","role":"authenticated"}';
select throws_ok($$select public.cancel_request(100070)$$, 'P0001', 'error.notQueued', 'deny-cancel-notQueued: error.notQueued');
reset role;
select is(pg_temp.status(100070), 'READING', 'deny-cancel-notQueued 그대로: status');
select is(pg_temp.holder(100070), '모모', 'deny-cancel-notQueued 그대로: holder');
select is(pg_temp.pass_to(100070), null, 'deny-cancel-notQueued 그대로: passTo');
select is(pg_temp.queue(100070), array['두부']::text[], 'deny-cancel-notQueued 그대로: queue');
select is(pg_temp.readers(100070), array['보리:CIRCULATION']::text[], 'deny-cancel-notQueued 그대로: readers');
select is(pg_temp.events(100070), '{}'::text[], 'deny-cancel-notQueued 그대로: events');

-- deny-pending-cancel
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100080, '9784840009817', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100080, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100080, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b005","role":"authenticated"}';
select throws_ok($$select public.cancel_request(100080)$$, 'P0001', 'error.notActiveMember', 'deny-pending-cancel: error.notActiveMember');
reset role;
select is(pg_temp.status(100080), 'READING', 'deny-pending-cancel 그대로: status');
select is(pg_temp.holder(100080), '모모', 'deny-pending-cancel 그대로: holder');
select is(pg_temp.pass_to(100080), null, 'deny-pending-cancel 그대로: passTo');
select is(pg_temp.queue(100080), array['두부']::text[], 'deny-pending-cancel 그대로: queue');
select is(pg_temp.readers(100080), array['보리:CIRCULATION']::text[], 'deny-pending-cancel 그대로: readers');
select is(pg_temp.events(100080), '{}'::text[], 'deny-pending-cancel 그대로: events');

-- deny-cancel-return-in-transit
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100090, '9780538370667', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'IN_TRANSIT', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100090, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select throws_ok($$select public.cancel_request(100090)$$, 'P0001', 'error.notQueued', 'deny-cancel-return-in-transit: error.notQueued');
reset role;
select is(pg_temp.status(100090), 'IN_TRANSIT', 'deny-cancel-return-in-transit 그대로: status');
select is(pg_temp.holder(100090), '모모', 'deny-cancel-return-in-transit 그대로: holder');
select is(pg_temp.pass_to(100090), '보리', 'deny-cancel-return-in-transit 그대로: passTo');
select is(pg_temp.queue(100090), '{}'::text[], 'deny-cancel-return-in-transit 그대로: queue');
select is(pg_temp.readers(100090), array['모모:CIRCULATION']::text[], 'deny-cancel-return-in-transit 그대로: readers');
select is(pg_temp.events(100090), '{}'::text[], 'deny-cancel-return-in-transit 그대로: events');

-- T14-in-transit
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100100, '9785912635239', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'IN_TRANSIT', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100100, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds'),
  (100100, '00000000-0000-0000-0000-00000000b004', timestamptz '2026-11-01 09:00:00+09' + interval '2 seconds');
insert into public.reads (book_id, member_id, via) values
  (100100, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100100, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.cancel_request(100100)$$, 'T14-in-transit: 성공');
reset role;
select is(pg_temp.status(100100), 'READY_TO_PASS', 'T14-in-transit: status');
select is(pg_temp.holder(100100), '모모', 'T14-in-transit: holder');
select is(pg_temp.pass_to(100100), '콩이', 'T14-in-transit: passTo');
select is(pg_temp.queue(100100), array['콩이']::text[], 'T14-in-transit: queue');
select is(pg_temp.readers(100100), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'T14-in-transit: readers');
select is(pg_temp.events(100100), array['CANCEL']::text[], 'T14-in-transit: events');

select * from finish();
rollback;
