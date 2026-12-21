-- 생성 파일: 직접 고치지 마세요.
-- 원본: apps/web/src/domain/scenarios/book-transitions.json
-- 다시 만들기: npm run gen:pgtap -- --actions <행동>
begin;
-- 시드(supabase/seed.sql)의 시험용 책이 있어도 빈 책 표에서 시작한다 (롤백되는 트랜잭션 안)
truncate public.books restart identity cascade;

select plan(56);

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


-- T3
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100010, 'T3:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100010, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds'),
  (100010, '00000000-0000-0000-0000-00000000b004', timestamptz '2026-11-01 09:00:00+09' + interval '2 seconds');
insert into public.reads (book_id, member_id, via) values
  (100010, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b002","role":"authenticated"}';
select lives_ok($$select public.finish_reading(100010, date '2026-11-10')$$, 'T3: 성공');
reset role;
select is(pg_temp.status(100010), 'READY_TO_PASS', 'T3: status');
select is(pg_temp.holder(100010), '모모', 'T3: holder');
select is(pg_temp.pass_to(100010), '두부', 'T3: passTo');
select is(pg_temp.queue(100010), array['두부', '콩이']::text[], 'T3: queue');
select is(pg_temp.readers(100010), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'T3: readers');
select is(pg_temp.events(100010), array['FINISH']::text[], 'T3: events');

-- T3-owner-holder
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100020, 'T3-owner-holder:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100020, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.finish_reading(100020)$$, 'T3-owner-holder: 성공');
reset role;
select is(pg_temp.status(100020), 'READY_TO_PASS', 'T3-owner-holder: status');
select is(pg_temp.holder(100020), '보리', 'T3-owner-holder: holder');
select is(pg_temp.pass_to(100020), '두부', 'T3-owner-holder: passTo');
select is(pg_temp.queue(100020), array['두부']::text[], 'T3-owner-holder: queue');
select is(pg_temp.readers(100020), array['보리:CIRCULATION']::text[], 'T3-owner-holder: readers');
select is(pg_temp.events(100020), array['FINISH']::text[], 'T3-owner-holder: events');

-- T4
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100030, 'T4:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'READING', null, '00000000-0000-0000-0000-00000000b001');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.finish_reading(100030)$$, 'T4: 성공');
reset role;
select is(pg_temp.status(100030), 'AT_HOME', 'T4: status');
select is(pg_temp.holder(100030), '보리', 'T4: holder');
select is(pg_temp.pass_to(100030), null, 'T4: passTo');
select is(pg_temp.queue(100030), '{}'::text[], 'T4: queue');
select is(pg_temp.readers(100030), array['보리:CIRCULATION']::text[], 'T4: readers');
select is(pg_temp.events(100030), array['FINISH']::text[], 'T4: events');

-- T5
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100040, 'T5:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100040, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b002","role":"authenticated"}';
select lives_ok($$select public.finish_reading(100040, date '2026-11-30')$$, 'T5: 성공');
reset role;
select is(pg_temp.status(100040), 'HOLDING', 'T5: status');
select is(pg_temp.holder(100040), '모모', 'T5: holder');
select is(pg_temp.pass_to(100040), null, 'T5: passTo');
select is(pg_temp.queue(100040), '{}'::text[], 'T5: queue');
select is(pg_temp.readers(100040), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'T5: readers');
select is(pg_temp.events(100040), array['FINISH', 'HOLD']::text[], 'T5: events');

-- deny-finish-notHolder
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100050, 'deny-finish-notHolder:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100050, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100050, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select throws_ok($$select public.finish_reading(100050)$$, 'P0001', 'error.notHolder', 'deny-finish-notHolder: error.notHolder');
reset role;
select is(pg_temp.status(100050), 'READING', 'deny-finish-notHolder 그대로: status');
select is(pg_temp.holder(100050), '모모', 'deny-finish-notHolder 그대로: holder');
select is(pg_temp.pass_to(100050), null, 'deny-finish-notHolder 그대로: passTo');
select is(pg_temp.queue(100050), array['두부']::text[], 'deny-finish-notHolder 그대로: queue');
select is(pg_temp.readers(100050), array['보리:CIRCULATION']::text[], 'deny-finish-notHolder 그대로: readers');
select is(pg_temp.events(100050), '{}'::text[], 'deny-finish-notHolder 그대로: events');

-- deny-finish-notReading
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100060, 'deny-finish-notReading:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'HOLDING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100060, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100060, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b002","role":"authenticated"}';
select throws_ok($$select public.finish_reading(100060)$$, 'P0001', 'error.badState', 'deny-finish-notReading: error.badState');
reset role;
select is(pg_temp.status(100060), 'HOLDING', 'deny-finish-notReading 그대로: status');
select is(pg_temp.holder(100060), '모모', 'deny-finish-notReading 그대로: holder');
select is(pg_temp.pass_to(100060), null, 'deny-finish-notReading 그대로: passTo');
select is(pg_temp.queue(100060), '{}'::text[], 'deny-finish-notReading 그대로: queue');
select is(pg_temp.readers(100060), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'deny-finish-notReading 그대로: readers');
select is(pg_temp.events(100060), '{}'::text[], 'deny-finish-notReading 그대로: events');

-- deny-finish-futureDate
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100070, 'deny-finish-futureDate:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100070, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b002","role":"authenticated"}';
select throws_ok($$select public.finish_reading(100070, date '2999-01-01')$$, 'P0001', 'error.futureDate', 'deny-finish-futureDate: error.futureDate');
reset role;
select is(pg_temp.status(100070), 'READING', 'deny-finish-futureDate 그대로: status');
select is(pg_temp.holder(100070), '모모', 'deny-finish-futureDate 그대로: holder');
select is(pg_temp.pass_to(100070), null, 'deny-finish-futureDate 그대로: passTo');
select is(pg_temp.queue(100070), '{}'::text[], 'deny-finish-futureDate 그대로: queue');
select is(pg_temp.readers(100070), array['보리:CIRCULATION']::text[], 'deny-finish-futureDate 그대로: readers');
select is(pg_temp.events(100070), '{}'::text[], 'deny-finish-futureDate 그대로: events');

-- deny-pending-finish
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100080, 'deny-pending-finish:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100080, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b005","role":"authenticated"}';
select throws_ok($$select public.finish_reading(100080)$$, 'P0001', 'error.notActiveMember', 'deny-pending-finish: error.notActiveMember');
reset role;
select is(pg_temp.status(100080), 'READING', 'deny-pending-finish 그대로: status');
select is(pg_temp.holder(100080), '모모', 'deny-pending-finish 그대로: holder');
select is(pg_temp.pass_to(100080), null, 'deny-pending-finish 그대로: passTo');
select is(pg_temp.queue(100080), '{}'::text[], 'deny-pending-finish 그대로: queue');
select is(pg_temp.readers(100080), array['보리:CIRCULATION']::text[], 'deny-pending-finish 그대로: readers');
select is(pg_temp.events(100080), '{}'::text[], 'deny-pending-finish 그대로: events');

select * from finish();
rollback;
