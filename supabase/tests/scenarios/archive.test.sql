-- 생성 파일: 직접 고치지 마세요.
-- 원본: apps/web/src/domain/scenarios/book-transitions.json
-- 다시 만들기: npm run gen:pgtap -- --actions <행동>
begin;
-- 시드(supabase/seed.sql)의 시험용 책이 있어도 빈 책 표에서 시작한다 (롤백되는 트랜잭션 안)
truncate public.books restart identity cascade;

select plan(49);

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
  (100010, 'T19:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'AT_HOME', null, '00000000-0000-0000-0000-00000000b001');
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
  (100020, 'T19-reading-owner:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'READING', null, '00000000-0000-0000-0000-00000000b001');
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
  (100030, 'deny-archive-notOwner:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'AT_HOME', null, '00000000-0000-0000-0000-00000000b001');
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

-- deny-archive-notWithOwner
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100040, 'deny-archive-notWithOwner:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100040, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select throws_ok($$select public.archive_book(100040)$$, 'P0001', 'error.badState', 'deny-archive-notWithOwner: error.badState');
reset role;
select is(pg_temp.status(100040), 'READING', 'deny-archive-notWithOwner 그대로: status');
select is(pg_temp.holder(100040), '모모', 'deny-archive-notWithOwner 그대로: holder');
select is(pg_temp.pass_to(100040), null, 'deny-archive-notWithOwner 그대로: passTo');
select is(pg_temp.queue(100040), '{}'::text[], 'deny-archive-notWithOwner 그대로: queue');
select is(pg_temp.readers(100040), array['보리:CIRCULATION']::text[], 'deny-archive-notWithOwner 그대로: readers');
select is(pg_temp.events(100040), '{}'::text[], 'deny-archive-notWithOwner 그대로: events');

-- deny-archive-passing
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100050, 'deny-archive-passing:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100050, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100050, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select throws_ok($$select public.archive_book(100050)$$, 'P0001', 'error.badState', 'deny-archive-passing: error.badState');
reset role;
select is(pg_temp.status(100050), 'READY_TO_PASS', 'deny-archive-passing 그대로: status');
select is(pg_temp.holder(100050), '보리', 'deny-archive-passing 그대로: holder');
select is(pg_temp.pass_to(100050), '두부', 'deny-archive-passing 그대로: passTo');
select is(pg_temp.queue(100050), array['두부']::text[], 'deny-archive-passing 그대로: queue');
select is(pg_temp.readers(100050), array['보리:CIRCULATION']::text[], 'deny-archive-passing 그대로: readers');
select is(pg_temp.events(100050), '{}'::text[], 'deny-archive-passing 그대로: events');

-- deny-archive-archived
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100060, 'deny-archive-archived:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'ARCHIVED', null, '00000000-0000-0000-0000-00000000b001');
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
  (100070, 'deny-pending-archive:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'AT_HOME', null, '00000000-0000-0000-0000-00000000b001');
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

select * from finish();
rollback;
