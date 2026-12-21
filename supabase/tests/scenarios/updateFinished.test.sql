-- 생성 파일: 직접 고치지 마세요.
-- 원본: apps/web/src/domain/scenarios/book-transitions.json
-- 다시 만들기: npm run gen:pgtap -- --actions <행동>
begin;
-- 시드(supabase/seed.sql)의 시험용 책이 있어도 빈 책 표에서 시작한다 (롤백되는 트랜잭션 안)
truncate public.books restart identity cascade;

select plan(28);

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


-- edit-finished
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100010, 'edit-finished:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'HOLDING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100010, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100010, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b002","role":"authenticated"}';
select lives_ok($$select public.update_finished_at(100010, date '2026-11-01')$$, 'edit-finished: 성공');
reset role;
select is(pg_temp.status(100010), 'HOLDING', 'edit-finished: status');
select is(pg_temp.holder(100010), '모모', 'edit-finished: holder');
select is(pg_temp.pass_to(100010), null, 'edit-finished: passTo');
select is(pg_temp.queue(100010), '{}'::text[], 'edit-finished: queue');
select is(pg_temp.readers(100010), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'edit-finished: readers');
select is(pg_temp.events(100010), array['EDIT']::text[], 'edit-finished: events');

-- deny-updateFinished-notReader
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100020, 'deny-updateFinished-notReader:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100020, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select throws_ok($$select public.update_finished_at(100020, date '2026-11-01')$$, 'P0001', 'error.notReader', 'deny-updateFinished-notReader: error.notReader');
reset role;
select is(pg_temp.status(100020), 'READING', 'deny-updateFinished-notReader 그대로: status');
select is(pg_temp.holder(100020), '모모', 'deny-updateFinished-notReader 그대로: holder');
select is(pg_temp.pass_to(100020), null, 'deny-updateFinished-notReader 그대로: passTo');
select is(pg_temp.queue(100020), '{}'::text[], 'deny-updateFinished-notReader 그대로: queue');
select is(pg_temp.readers(100020), array['보리:CIRCULATION']::text[], 'deny-updateFinished-notReader 그대로: readers');
select is(pg_temp.events(100020), '{}'::text[], 'deny-updateFinished-notReader 그대로: events');

-- deny-updateFinished-futureDate
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100030, 'deny-updateFinished-futureDate:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100030, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select throws_ok($$select public.update_finished_at(100030, date '2999-01-01')$$, 'P0001', 'error.futureDate', 'deny-updateFinished-futureDate: error.futureDate');
reset role;
select is(pg_temp.status(100030), 'READING', 'deny-updateFinished-futureDate 그대로: status');
select is(pg_temp.holder(100030), '모모', 'deny-updateFinished-futureDate 그대로: holder');
select is(pg_temp.pass_to(100030), null, 'deny-updateFinished-futureDate 그대로: passTo');
select is(pg_temp.queue(100030), '{}'::text[], 'deny-updateFinished-futureDate 그대로: queue');
select is(pg_temp.readers(100030), array['보리:CIRCULATION']::text[], 'deny-updateFinished-futureDate 그대로: readers');
select is(pg_temp.events(100030), '{}'::text[], 'deny-updateFinished-futureDate 그대로: events');

-- deny-pending-updateFinished
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100040, 'deny-pending-updateFinished:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100040, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b005","role":"authenticated"}';
select throws_ok($$select public.update_finished_at(100040, date '2026-11-01')$$, 'P0001', 'error.notActiveMember', 'deny-pending-updateFinished: error.notActiveMember');
reset role;
select is(pg_temp.status(100040), 'READING', 'deny-pending-updateFinished 그대로: status');
select is(pg_temp.holder(100040), '모모', 'deny-pending-updateFinished 그대로: holder');
select is(pg_temp.pass_to(100040), null, 'deny-pending-updateFinished 그대로: passTo');
select is(pg_temp.queue(100040), '{}'::text[], 'deny-pending-updateFinished 그대로: queue');
select is(pg_temp.readers(100040), array['보리:CIRCULATION']::text[], 'deny-pending-updateFinished 그대로: readers');
select is(pg_temp.events(100040), '{}'::text[], 'deny-pending-updateFinished 그대로: events');

select * from finish();
rollback;
