-- 생성 파일: 직접 고치지 마세요.
-- 원본: apps/web/src/domain/scenarios/book-transitions.json
-- 다시 만들기: npm run gen:pgtap -- --actions <행동>
begin;
-- 시드(supabase/seed.sql)의 시험용 책이 있어도 빈 책 표에서 시작한다 (롤백되는 트랜잭션 안)
truncate public.books restart identity cascade;

select plan(71);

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


-- T1
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select set_config('scn.book', public.register_book('9789384466825', '봄날의 책', null, null, null, '00000000-0000-0000-0000-00000000b001', 'READ_NOW')::text, true)$$, 'T1: 성공');
reset role;
select is(pg_temp.status(nullif(current_setting('scn.book', true), '')::bigint), 'READING', 'T1: status');
select is(pg_temp.owner(nullif(current_setting('scn.book', true), '')::bigint), '보리', 'T1: owner');
select is(pg_temp.holder(nullif(current_setting('scn.book', true), '')::bigint), '보리', 'T1: holder');
select is(pg_temp.pass_to(nullif(current_setting('scn.book', true), '')::bigint), null, 'T1: passTo');
select is(pg_temp.isbn(nullif(current_setting('scn.book', true), '')::bigint), '9789384466825', 'T1: isbn');
select is(pg_temp.queue(nullif(current_setting('scn.book', true), '')::bigint), '{}'::text[], 'T1: queue');
select is(pg_temp.readers(nullif(current_setting('scn.book', true), '')::bigint), '{}'::text[], 'T1: readers');
select is(pg_temp.events(nullif(current_setting('scn.book', true), '')::bigint), array['REGISTER']::text[], 'T1: events');

-- T1-other-owner
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b002","role":"authenticated"}';
select lives_ok($$select set_config('scn.book', public.register_book('9786076921924', '봄날의 책', null, null, null, '00000000-0000-0000-0000-00000000b001', 'READ_NOW')::text, true)$$, 'T1-other-owner: 성공');
reset role;
select is(pg_temp.status(nullif(current_setting('scn.book', true), '')::bigint), 'READING', 'T1-other-owner: status');
select is(pg_temp.owner(nullif(current_setting('scn.book', true), '')::bigint), '보리', 'T1-other-owner: owner');
select is(pg_temp.holder(nullif(current_setting('scn.book', true), '')::bigint), '보리', 'T1-other-owner: holder');
select is(pg_temp.pass_to(nullif(current_setting('scn.book', true), '')::bigint), null, 'T1-other-owner: passTo');
select is(pg_temp.isbn(nullif(current_setting('scn.book', true), '')::bigint), '9786076921924', 'T1-other-owner: isbn');
select is(pg_temp.queue(nullif(current_setting('scn.book', true), '')::bigint), '{}'::text[], 'T1-other-owner: queue');
select is(pg_temp.readers(nullif(current_setting('scn.book', true), '')::bigint), '{}'::text[], 'T1-other-owner: readers');
select is(pg_temp.events(nullif(current_setting('scn.book', true), '')::bigint), array['REGISTER']::text[], 'T1-other-owner: events');

-- T2
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select set_config('scn.book', public.register_book('9787149800522', '봄날의 책', null, null, null, '00000000-0000-0000-0000-00000000b001', 'ALREADY_READ')::text, true)$$, 'T2: 성공');
reset role;
select is(pg_temp.status(nullif(current_setting('scn.book', true), '')::bigint), 'AT_HOME', 'T2: status');
select is(pg_temp.owner(nullif(current_setting('scn.book', true), '')::bigint), '보리', 'T2: owner');
select is(pg_temp.holder(nullif(current_setting('scn.book', true), '')::bigint), '보리', 'T2: holder');
select is(pg_temp.pass_to(nullif(current_setting('scn.book', true), '')::bigint), null, 'T2: passTo');
select is(pg_temp.isbn(nullif(current_setting('scn.book', true), '')::bigint), '9787149800522', 'T2: isbn');
select is(pg_temp.queue(nullif(current_setting('scn.book', true), '')::bigint), '{}'::text[], 'T2: queue');
select is(pg_temp.readers(nullif(current_setting('scn.book', true), '')::bigint), array['보리:CIRCULATION']::text[], 'T2: readers');
select is(pg_temp.events(nullif(current_setting('scn.book', true), '')::bigint), array['REGISTER']::text[], 'T2: events');

-- T2b
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select set_config('scn.book', public.register_book(null, '봄날의 책', null, null, null, '00000000-0000-0000-0000-00000000b001', 'LEND_FIRST')::text, true)$$, 'T2b: 성공');
reset role;
select is(pg_temp.status(nullif(current_setting('scn.book', true), '')::bigint), 'AT_HOME', 'T2b: status');
select is(pg_temp.owner(nullif(current_setting('scn.book', true), '')::bigint), '보리', 'T2b: owner');
select is(pg_temp.holder(nullif(current_setting('scn.book', true), '')::bigint), '보리', 'T2b: holder');
select is(pg_temp.pass_to(nullif(current_setting('scn.book', true), '')::bigint), null, 'T2b: passTo');
select is(pg_temp.isbn(nullif(current_setting('scn.book', true), '')::bigint), null, 'T2b: isbn');
select is(pg_temp.queue(nullif(current_setting('scn.book', true), '')::bigint), '{}'::text[], 'T2b: queue');
select is(pg_temp.readers(nullif(current_setting('scn.book', true), '')::bigint), '{}'::text[], 'T2b: readers');
select is(pg_temp.events(nullif(current_setting('scn.book', true), '')::bigint), array['REGISTER']::text[], 'T2b: events');

-- deny-register-ownerNotActive
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select throws_ok($$select set_config('scn.book', public.register_book('9782523616324', '봄날의 책', null, null, null, '00000000-0000-0000-0000-00000000b005', 'READ_NOW')::text, true)$$, 'P0001', 'error.ownerNotActive', 'deny-register-ownerNotActive: error.ownerNotActive');
reset role;
select is((select count(*) from public.books where id < 100000), 4::bigint, 'deny-register-ownerNotActive: 책이 생기지 않음');

-- deny-pending-register
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b005","role":"authenticated"}';
select throws_ok($$select set_config('scn.book', public.register_book('9780907522367', '봄날의 책', null, null, null, '00000000-0000-0000-0000-00000000b005', 'READ_NOW')::text, true)$$, 'P0001', 'error.notActiveMember', 'deny-pending-register: error.notActiveMember');
reset role;
select is((select count(*) from public.books where id < 100000), 4::bigint, 'deny-pending-register: 책이 생기지 않음');

-- R-holder-done
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select set_config('scn.book', public.register_book('9784952436548', '봄날의 책', null, null, null, '00000000-0000-0000-0000-00000000b001', 'ALREADY_READ', '00000000-0000-0000-0000-00000000b002'::uuid, true)::text, true)$$, 'R-holder-done: 성공');
reset role;
select is(pg_temp.status(nullif(current_setting('scn.book', true), '')::bigint), 'HOLDING', 'R-holder-done: status');
select is(pg_temp.owner(nullif(current_setting('scn.book', true), '')::bigint), '보리', 'R-holder-done: owner');
select is(pg_temp.holder(nullif(current_setting('scn.book', true), '')::bigint), '모모', 'R-holder-done: holder');
select is(pg_temp.pass_to(nullif(current_setting('scn.book', true), '')::bigint), null, 'R-holder-done: passTo');
select is(pg_temp.isbn(nullif(current_setting('scn.book', true), '')::bigint), '9784952436548', 'R-holder-done: isbn');
select is(pg_temp.queue(nullif(current_setting('scn.book', true), '')::bigint), '{}'::text[], 'R-holder-done: queue');
select is(pg_temp.readers(nullif(current_setting('scn.book', true), '')::bigint), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'R-holder-done: readers');
select is(pg_temp.events(nullif(current_setting('scn.book', true), '')::bigint), array['REGISTER']::text[], 'R-holder-done: events');

-- R-holder-reading
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select set_config('scn.book', public.register_book('9780587603872', '봄날의 책', null, null, null, '00000000-0000-0000-0000-00000000b001', 'LEND_FIRST', '00000000-0000-0000-0000-00000000b002'::uuid, false)::text, true)$$, 'R-holder-reading: 성공');
reset role;
select is(pg_temp.status(nullif(current_setting('scn.book', true), '')::bigint), 'READING', 'R-holder-reading: status');
select is(pg_temp.owner(nullif(current_setting('scn.book', true), '')::bigint), '보리', 'R-holder-reading: owner');
select is(pg_temp.holder(nullif(current_setting('scn.book', true), '')::bigint), '모모', 'R-holder-reading: holder');
select is(pg_temp.pass_to(nullif(current_setting('scn.book', true), '')::bigint), null, 'R-holder-reading: passTo');
select is(pg_temp.isbn(nullif(current_setting('scn.book', true), '')::bigint), '9780587603872', 'R-holder-reading: isbn');
select is(pg_temp.queue(nullif(current_setting('scn.book', true), '')::bigint), '{}'::text[], 'R-holder-reading: queue');
select is(pg_temp.readers(nullif(current_setting('scn.book', true), '')::bigint), '{}'::text[], 'R-holder-reading: readers');
select is(pg_temp.events(nullif(current_setting('scn.book', true), '')::bigint), array['REGISTER']::text[], 'R-holder-reading: events');

-- R-holder-self
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select set_config('scn.book', public.register_book('9787213040331', '봄날의 책', null, null, null, '00000000-0000-0000-0000-00000000b001', 'ALREADY_READ', '00000000-0000-0000-0000-00000000b001'::uuid, true)::text, true)$$, 'R-holder-self: 성공');
reset role;
select is(pg_temp.status(nullif(current_setting('scn.book', true), '')::bigint), 'AT_HOME', 'R-holder-self: status');
select is(pg_temp.owner(nullif(current_setting('scn.book', true), '')::bigint), '보리', 'R-holder-self: owner');
select is(pg_temp.holder(nullif(current_setting('scn.book', true), '')::bigint), '보리', 'R-holder-self: holder');
select is(pg_temp.pass_to(nullif(current_setting('scn.book', true), '')::bigint), null, 'R-holder-self: passTo');
select is(pg_temp.isbn(nullif(current_setting('scn.book', true), '')::bigint), '9787213040331', 'R-holder-self: isbn');
select is(pg_temp.queue(nullif(current_setting('scn.book', true), '')::bigint), '{}'::text[], 'R-holder-self: queue');
select is(pg_temp.readers(nullif(current_setting('scn.book', true), '')::bigint), array['보리:CIRCULATION']::text[], 'R-holder-self: readers');
select is(pg_temp.events(nullif(current_setting('scn.book', true), '')::bigint), array['REGISTER']::text[], 'R-holder-self: events');

-- deny-register-holder-read-now
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select throws_ok($$select set_config('scn.book', public.register_book('9785251362046', '봄날의 책', null, null, null, '00000000-0000-0000-0000-00000000b001', 'READ_NOW', '00000000-0000-0000-0000-00000000b002'::uuid, false)::text, true)$$, 'P0001', 'error.badState', 'deny-register-holder-read-now: error.badState');
reset role;
select is((select count(*) from public.books where id < 100000), 7::bigint, 'deny-register-holder-read-now: 책이 생기지 않음');

-- deny-register-holder-pending
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select throws_ok($$select set_config('scn.book', public.register_book('9787920624074', '봄날의 책', null, null, null, '00000000-0000-0000-0000-00000000b001', 'ALREADY_READ', '00000000-0000-0000-0000-00000000b005'::uuid, true)::text, true)$$, 'P0001', 'error.badHolder', 'deny-register-holder-pending: error.badHolder');
reset role;
select is((select count(*) from public.books where id < 100000), 7::bigint, 'deny-register-holder-pending: 책이 생기지 않음');

select * from finish();
rollback;
