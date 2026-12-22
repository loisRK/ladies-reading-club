-- 생성 파일: 직접 고치지 마세요.
-- 원본: apps/web/src/domain/scenarios/book-transitions.json
-- 다시 만들기: npm run gen:pgtap -- --actions <행동>
begin;
-- 시드(supabase/seed.sql)의 시험용 책이 있어도 빈 책 표에서 시작한다 (롤백되는 트랜잭션 안)
truncate public.books restart identity cascade;

select plan(35);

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


-- T6
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100010, 'T6:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'HOLDING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100010, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100010, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.reclaim_book(100010)$$, 'T6: 성공');
reset role;
select is(pg_temp.status(100010), 'RETURNING', 'T6: status');
select is(pg_temp.holder(100010), '모모', 'T6: holder');
select is(pg_temp.pass_to(100010), '보리', 'T6: passTo');
select is(pg_temp.queue(100010), '{}'::text[], 'T6: queue');
select is(pg_temp.readers(100010), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'T6: readers');
select is(pg_temp.events(100010), array['RECLAIM']::text[], 'T6: events');

-- T6-owner-unread
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100020, 'T6-owner-unread:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'HOLDING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100020, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.reclaim_book(100020)$$, 'T6-owner-unread: 성공');
reset role;
select is(pg_temp.status(100020), 'RETURNING', 'T6-owner-unread: status');
select is(pg_temp.holder(100020), '모모', 'T6-owner-unread: holder');
select is(pg_temp.pass_to(100020), '보리', 'T6-owner-unread: passTo');
select is(pg_temp.queue(100020), '{}'::text[], 'T6-owner-unread: queue');
select is(pg_temp.readers(100020), array['모모:CIRCULATION']::text[], 'T6-owner-unread: readers');
select is(pg_temp.events(100020), array['RECLAIM']::text[], 'T6-owner-unread: events');

-- deny-reclaim-notOwner
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100030, 'deny-reclaim-notOwner:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'HOLDING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100030, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100030, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select throws_ok($$select public.reclaim_book(100030)$$, 'P0001', 'error.notOwner', 'deny-reclaim-notOwner: error.notOwner');
reset role;
select is(pg_temp.status(100030), 'HOLDING', 'deny-reclaim-notOwner 그대로: status');
select is(pg_temp.holder(100030), '모모', 'deny-reclaim-notOwner 그대로: holder');
select is(pg_temp.pass_to(100030), null, 'deny-reclaim-notOwner 그대로: passTo');
select is(pg_temp.queue(100030), '{}'::text[], 'deny-reclaim-notOwner 그대로: queue');
select is(pg_temp.readers(100030), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'deny-reclaim-notOwner 그대로: readers');
select is(pg_temp.events(100030), '{}'::text[], 'deny-reclaim-notOwner 그대로: events');

-- deny-reclaim-notHolding
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100040, 'deny-reclaim-notHolding:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100040, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select throws_ok($$select public.reclaim_book(100040)$$, 'P0001', 'error.badState', 'deny-reclaim-notHolding: error.badState');
reset role;
select is(pg_temp.status(100040), 'READING', 'deny-reclaim-notHolding 그대로: status');
select is(pg_temp.holder(100040), '모모', 'deny-reclaim-notHolding 그대로: holder');
select is(pg_temp.pass_to(100040), null, 'deny-reclaim-notHolding 그대로: passTo');
select is(pg_temp.queue(100040), '{}'::text[], 'deny-reclaim-notHolding 그대로: queue');
select is(pg_temp.readers(100040), array['보리:CIRCULATION']::text[], 'deny-reclaim-notHolding 그대로: readers');
select is(pg_temp.events(100040), '{}'::text[], 'deny-reclaim-notHolding 그대로: events');

-- deny-pending-reclaim
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100050, 'deny-pending-reclaim:A', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'HOLDING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100050, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100050, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b005","role":"authenticated"}';
select throws_ok($$select public.reclaim_book(100050)$$, 'P0001', 'error.notActiveMember', 'deny-pending-reclaim: error.notActiveMember');
reset role;
select is(pg_temp.status(100050), 'HOLDING', 'deny-pending-reclaim 그대로: status');
select is(pg_temp.holder(100050), '모모', 'deny-pending-reclaim 그대로: holder');
select is(pg_temp.pass_to(100050), null, 'deny-pending-reclaim 그대로: passTo');
select is(pg_temp.queue(100050), '{}'::text[], 'deny-pending-reclaim 그대로: queue');
select is(pg_temp.readers(100050), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'deny-pending-reclaim 그대로: readers');
select is(pg_temp.events(100050), '{}'::text[], 'deny-pending-reclaim 그대로: events');

select * from finish();
rollback;
