-- 생성 파일: 직접 고치지 마세요.
-- 원본: apps/web/src/domain/scenarios/book-transitions.json
-- 다시 만들기: npm run gen:pgtap -- --actions <행동>
begin;
-- 시드(supabase/seed.sql)의 시험용 책이 있어도 빈 책 표에서 시작한다 (롤백되는 트랜잭션 안)
truncate public.books restart identity cascade;

select plan(75);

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


-- T11
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100010, '9780634714726', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100010, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100010, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100010, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b002","role":"authenticated"}';
select lives_ok($$select public.mark_sent(array[100010]::bigint[], '00000000-0000-0000-0000-00000000b003'::uuid)$$, 'T11: 성공');
reset role;
select is(pg_temp.status(100010), 'IN_TRANSIT', 'T11: status');
select is(pg_temp.holder(100010), '모모', 'T11: holder');
select is(pg_temp.pass_to(100010), '두부', 'T11: passTo');
select is(pg_temp.queue(100010), array['두부']::text[], 'T11: queue');
select is(pg_temp.readers(100010), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'T11: readers');
select is(pg_temp.events(100010), array['SEND']::text[], 'T11: events');

-- T11-return
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100020, '9788212165040', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'RETURNING', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100020, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b002","role":"authenticated"}';
select lives_ok($$select public.mark_sent(array[100020]::bigint[], '00000000-0000-0000-0000-00000000b001'::uuid)$$, 'T11-return: 성공');
reset role;
select is(pg_temp.status(100020), 'IN_TRANSIT', 'T11-return: status');
select is(pg_temp.holder(100020), '모모', 'T11-return: holder');
select is(pg_temp.pass_to(100020), '보리', 'T11-return: passTo');
select is(pg_temp.queue(100020), '{}'::text[], 'T11-return: queue');
select is(pg_temp.readers(100020), array['모모:CIRCULATION']::text[], 'T11-return: readers');
select is(pg_temp.events(100020), array['SEND']::text[], 'T11-return: events');

-- T11-multi
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100030, '9785950888910', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100030, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100030, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100030, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100031, '9781060732769', '가상책', '00000000-0000-0000-0000-00000000b004', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b004');
insert into public.requests (book_id, member_id, requested_at) values
  (100031, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100031, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b002","role":"authenticated"}';
select lives_ok($$select public.mark_sent(array[100030, 100031]::bigint[], '00000000-0000-0000-0000-00000000b003'::uuid)$$, 'T11-multi: 성공');
reset role;
select is(pg_temp.status(100030), 'IN_TRANSIT', 'T11-multi: status');
select is(pg_temp.holder(100030), '모모', 'T11-multi: holder');
select is(pg_temp.pass_to(100030), '두부', 'T11-multi: passTo');
select is(pg_temp.queue(100030), array['두부']::text[], 'T11-multi: queue');
select is(pg_temp.readers(100030), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'T11-multi: readers');
select is(pg_temp.events(100030), array['SEND']::text[], 'T11-multi: events');
select is(pg_temp.status(100031), 'IN_TRANSIT', 'T11-multi B: status');
select is(pg_temp.holder(100031), '모모', 'T11-multi B: holder');
select is(pg_temp.pass_to(100031), '두부', 'T11-multi B: passTo');
select is(pg_temp.queue(100031), array['두부']::text[], 'T11-multi B: queue');
select is(pg_temp.readers(100031), array['모모:CIRCULATION']::text[], 'T11-multi B: readers');
select is(pg_temp.events(100031), array['SEND']::text[], 'T11-multi B: events');

-- deny-send-notHolder
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100040, '9785310576731', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100040, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100040, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100040, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select throws_ok($$select public.mark_sent(array[100040]::bigint[], '00000000-0000-0000-0000-00000000b003'::uuid)$$, 'P0001', 'error.notHolder', 'deny-send-notHolder: error.notHolder');
reset role;
select is(pg_temp.status(100040), 'READY_TO_PASS', 'deny-send-notHolder 그대로: status');
select is(pg_temp.holder(100040), '모모', 'deny-send-notHolder 그대로: holder');
select is(pg_temp.pass_to(100040), '두부', 'deny-send-notHolder 그대로: passTo');
select is(pg_temp.queue(100040), array['두부']::text[], 'deny-send-notHolder 그대로: queue');
select is(pg_temp.readers(100040), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'deny-send-notHolder 그대로: readers');
select is(pg_temp.events(100040), '{}'::text[], 'deny-send-notHolder 그대로: events');

-- deny-send-reading
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100050, '9788643120286', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100050, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b002","role":"authenticated"}';
select throws_ok($$select public.mark_sent(array[100050]::bigint[], null)$$, 'P0001', 'error.badState', 'deny-send-reading: error.badState');
reset role;
select is(pg_temp.status(100050), 'READING', 'deny-send-reading 그대로: status');
select is(pg_temp.holder(100050), '모모', 'deny-send-reading 그대로: holder');
select is(pg_temp.pass_to(100050), null, 'deny-send-reading 그대로: passTo');
select is(pg_temp.queue(100050), '{}'::text[], 'deny-send-reading 그대로: queue');
select is(pg_temp.readers(100050), array['보리:CIRCULATION']::text[], 'deny-send-reading 그대로: readers');
select is(pg_temp.events(100050), '{}'::text[], 'deny-send-reading 그대로: events');

-- deny-send-inTransit
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100060, '9781974716489', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'IN_TRANSIT', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100060, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100060, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100060, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b002","role":"authenticated"}';
select throws_ok($$select public.mark_sent(array[100060]::bigint[], '00000000-0000-0000-0000-00000000b003'::uuid)$$, 'P0001', 'error.badState', 'deny-send-inTransit: error.badState');
reset role;
select is(pg_temp.status(100060), 'IN_TRANSIT', 'deny-send-inTransit 그대로: status');
select is(pg_temp.holder(100060), '모모', 'deny-send-inTransit 그대로: holder');
select is(pg_temp.pass_to(100060), '두부', 'deny-send-inTransit 그대로: passTo');
select is(pg_temp.queue(100060), array['두부']::text[], 'deny-send-inTransit 그대로: queue');
select is(pg_temp.readers(100060), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'deny-send-inTransit 그대로: readers');
select is(pg_temp.events(100060), '{}'::text[], 'deny-send-inTransit 그대로: events');

-- deny-send-archived
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100070, '9780208412630', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'ARCHIVED', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100070, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select throws_ok($$select public.mark_sent(array[100070]::bigint[], null)$$, 'P0001', 'error.archived', 'deny-send-archived: error.archived');
reset role;
select is(pg_temp.status(100070), 'ARCHIVED', 'deny-send-archived 그대로: status');
select is(pg_temp.holder(100070), '보리', 'deny-send-archived 그대로: holder');
select is(pg_temp.pass_to(100070), null, 'deny-send-archived 그대로: passTo');
select is(pg_temp.queue(100070), '{}'::text[], 'deny-send-archived 그대로: queue');
select is(pg_temp.readers(100070), array['보리:CIRCULATION']::text[], 'deny-send-archived 그대로: readers');
select is(pg_temp.events(100070), '{}'::text[], 'deny-send-archived 그대로: events');

-- deny-pending-send
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100080, '9783856134094', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100080, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100080, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100080, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b005","role":"authenticated"}';
select throws_ok($$select public.mark_sent(array[100080]::bigint[], '00000000-0000-0000-0000-00000000b003'::uuid)$$, 'P0001', 'error.notActiveMember', 'deny-pending-send: error.notActiveMember');
reset role;
select is(pg_temp.status(100080), 'READY_TO_PASS', 'deny-pending-send 그대로: status');
select is(pg_temp.holder(100080), '모모', 'deny-pending-send 그대로: holder');
select is(pg_temp.pass_to(100080), '두부', 'deny-pending-send 그대로: passTo');
select is(pg_temp.queue(100080), array['두부']::text[], 'deny-pending-send 그대로: queue');
select is(pg_temp.readers(100080), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'deny-pending-send 그대로: readers');
select is(pg_temp.events(100080), '{}'::text[], 'deny-pending-send 그대로: events');

-- deny-send-multi-notHolder
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100090, '9785222549583', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100090, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100090, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100090, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100091, '9786963550604', '가상책', '00000000-0000-0000-0000-00000000b004', '00000000-0000-0000-0000-00000000b004', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b004');
insert into public.requests (book_id, member_id, requested_at) values
  (100091, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100091, '00000000-0000-0000-0000-00000000b004', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b002","role":"authenticated"}';
select throws_ok($$select public.mark_sent(array[100090, 100091]::bigint[], '00000000-0000-0000-0000-00000000b003'::uuid)$$, 'P0001', 'error.notHolder', 'deny-send-multi-notHolder: error.notHolder');
reset role;
select is(pg_temp.status(100090), 'READY_TO_PASS', 'deny-send-multi-notHolder 그대로: status');
select is(pg_temp.holder(100090), '모모', 'deny-send-multi-notHolder 그대로: holder');
select is(pg_temp.pass_to(100090), '두부', 'deny-send-multi-notHolder 그대로: passTo');
select is(pg_temp.queue(100090), array['두부']::text[], 'deny-send-multi-notHolder 그대로: queue');
select is(pg_temp.readers(100090), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'deny-send-multi-notHolder 그대로: readers');
select is(pg_temp.events(100090), '{}'::text[], 'deny-send-multi-notHolder 그대로: events');
select is(pg_temp.status(100091), 'READY_TO_PASS', 'deny-send-multi-notHolder 그대로 B: status');
select is(pg_temp.holder(100091), '콩이', 'deny-send-multi-notHolder 그대로 B: holder');
select is(pg_temp.pass_to(100091), '두부', 'deny-send-multi-notHolder 그대로 B: passTo');
select is(pg_temp.queue(100091), array['두부']::text[], 'deny-send-multi-notHolder 그대로 B: queue');
select is(pg_temp.readers(100091), array['콩이:CIRCULATION']::text[], 'deny-send-multi-notHolder 그대로 B: readers');
select is(pg_temp.events(100091), '{}'::text[], 'deny-send-multi-notHolder 그대로 B: events');

select * from finish();
rollback;
