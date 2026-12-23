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


-- T19
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100010, '9785504822969', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'AT_HOME', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100010, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.archive_book(100010)$$, 'T19: 성공');
reset role;
select is(pg_temp.status(100010), 'ARCHIVED', 'T19: status');
select is(pg_temp.holder(100010), '보리', 'T19: holder');
select is(pg_temp.pass_to(100010), null, 'T19: passTo');
select is(pg_temp.queue(100010), '{}'::text[], 'T19: queue');
select is(pg_temp.readers(100010), array['보리:CIRCULATION']::text[], 'T19: readers');
select is(pg_temp.events(100010), array['ARCHIVE']::text[], 'T19: events');

-- T19-reading-owner
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100020, '9783330379893', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100020, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds'),
  (100020, '00000000-0000-0000-0000-00000000b004', timestamptz '2026-11-01 09:00:00+09' + interval '2 seconds');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.archive_book(100020)$$, 'T19-reading-owner: 성공');
reset role;
select is(pg_temp.status(100020), 'ARCHIVED', 'T19-reading-owner: status');
select is(pg_temp.holder(100020), '보리', 'T19-reading-owner: holder');
select is(pg_temp.pass_to(100020), null, 'T19-reading-owner: passTo');
select is(pg_temp.queue(100020), '{}'::text[], 'T19-reading-owner: queue');
select is(pg_temp.readers(100020), '{}'::text[], 'T19-reading-owner: readers');
select is(pg_temp.events(100020), array['ARCHIVE']::text[], 'T19-reading-owner: events');

-- deny-archive-notOwner
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100030, '9782501323500', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'AT_HOME', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100030, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select throws_ok($$select public.archive_book(100030)$$, 'P0001', 'error.notOwner', 'deny-archive-notOwner: error.notOwner');
reset role;
select is(pg_temp.status(100030), 'AT_HOME', 'deny-archive-notOwner 그대로: status');
select is(pg_temp.holder(100030), '보리', 'deny-archive-notOwner 그대로: holder');
select is(pg_temp.pass_to(100030), null, 'deny-archive-notOwner 그대로: passTo');
select is(pg_temp.queue(100030), '{}'::text[], 'deny-archive-notOwner 그대로: queue');
select is(pg_temp.readers(100030), array['보리:CIRCULATION']::text[], 'deny-archive-notOwner 그대로: readers');
select is(pg_temp.events(100030), '{}'::text[], 'deny-archive-notOwner 그대로: events');

-- T19-friend-has-it
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100040, '9780078733711', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100040, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100040, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.archive_book(100040)$$, 'T19-friend-has-it: 성공');
reset role;
select is(pg_temp.status(100040), 'ARCHIVED', 'T19-friend-has-it: status');
select is(pg_temp.holder(100040), '모모', 'T19-friend-has-it: holder');
select is(pg_temp.pass_to(100040), null, 'T19-friend-has-it: passTo');
select is(pg_temp.queue(100040), '{}'::text[], 'T19-friend-has-it: queue');
select is(pg_temp.readers(100040), array['보리:CIRCULATION']::text[], 'T19-friend-has-it: readers');
select is(pg_temp.events(100040), array['ARCHIVE']::text[], 'T19-friend-has-it: events');

-- T19-passing
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100050, '9785088230524', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100050, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100050, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.archive_book(100050)$$, 'T19-passing: 성공');
reset role;
select is(pg_temp.status(100050), 'ARCHIVED', 'T19-passing: status');
select is(pg_temp.holder(100050), '보리', 'T19-passing: holder');
select is(pg_temp.pass_to(100050), null, 'T19-passing: passTo');
select is(pg_temp.queue(100050), '{}'::text[], 'T19-passing: queue');
select is(pg_temp.readers(100050), array['보리:CIRCULATION']::text[], 'T19-passing: readers');
select is(pg_temp.events(100050), array['ARCHIVE']::text[], 'T19-passing: events');

-- deny-archive-archived
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100060, '9787956631622', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'ARCHIVED', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100060, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select throws_ok($$select public.archive_book(100060)$$, 'P0001', 'error.archived', 'deny-archive-archived: error.archived');
reset role;
select is(pg_temp.status(100060), 'ARCHIVED', 'deny-archive-archived 그대로: status');
select is(pg_temp.holder(100060), '보리', 'deny-archive-archived 그대로: holder');
select is(pg_temp.pass_to(100060), null, 'deny-archive-archived 그대로: passTo');
select is(pg_temp.queue(100060), '{}'::text[], 'deny-archive-archived 그대로: queue');
select is(pg_temp.readers(100060), array['보리:CIRCULATION']::text[], 'deny-archive-archived 그대로: readers');
select is(pg_temp.events(100060), '{}'::text[], 'deny-archive-archived 그대로: events');

-- deny-pending-archive
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100070, '9788285559157', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'AT_HOME', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100070, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b005","role":"authenticated"}';
select throws_ok($$select public.archive_book(100070)$$, 'P0001', 'error.notActiveMember', 'deny-pending-archive: error.notActiveMember');
reset role;
select is(pg_temp.status(100070), 'AT_HOME', 'deny-pending-archive 그대로: status');
select is(pg_temp.holder(100070), '보리', 'deny-pending-archive 그대로: holder');
select is(pg_temp.pass_to(100070), null, 'deny-pending-archive 그대로: passTo');
select is(pg_temp.queue(100070), '{}'::text[], 'deny-pending-archive 그대로: queue');
select is(pg_temp.readers(100070), array['보리:CIRCULATION']::text[], 'deny-pending-archive 그대로: readers');
select is(pg_temp.events(100070), '{}'::text[], 'deny-pending-archive 그대로: events');

-- deny-archive-in-transit
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100080, '9789030286850', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'IN_TRANSIT', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100080, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100080, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select throws_ok($$select public.archive_book(100080)$$, 'P0001', 'error.badState', 'deny-archive-in-transit: error.badState');
reset role;
select is(pg_temp.status(100080), 'IN_TRANSIT', 'deny-archive-in-transit 그대로: status');
select is(pg_temp.holder(100080), '모모', 'deny-archive-in-transit 그대로: holder');
select is(pg_temp.pass_to(100080), '두부', 'deny-archive-in-transit 그대로: passTo');
select is(pg_temp.queue(100080), array['두부']::text[], 'deny-archive-in-transit 그대로: queue');
select is(pg_temp.readers(100080), array['모모:CIRCULATION']::text[], 'deny-archive-in-transit 그대로: readers');
select is(pg_temp.events(100080), '{}'::text[], 'deny-archive-in-transit 그대로: events');

select * from finish();
rollback;
