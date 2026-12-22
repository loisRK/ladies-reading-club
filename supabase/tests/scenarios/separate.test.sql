-- 생성 파일: 직접 고치지 마세요.
-- 원본: apps/web/src/domain/scenarios/book-transitions.json
-- 다시 만들기: npm run gen:pgtap -- --actions <행동>
begin;
-- 시드(supabase/seed.sql)의 시험용 책이 있어도 빈 책 표에서 시작한다 (롤백되는 트랜잭션 안)
truncate public.books restart identity cascade;

select plan(84);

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


-- T18
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100010, '9787733472758', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100010, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.mark_read_separately(100010, date '2026-10-01')$$, 'T18: 성공');
reset role;
select is(pg_temp.status(100010), 'READING', 'T18: status');
select is(pg_temp.holder(100010), '모모', 'T18: holder');
select is(pg_temp.pass_to(100010), null, 'T18: passTo');
select is(pg_temp.queue(100010), '{}'::text[], 'T18: queue');
select is(pg_temp.readers(100010), array['보리:CIRCULATION', '두부:SEPARATE']::text[], 'T18: readers');
select is(pg_temp.events(100010), array['SEPARATE_READ']::text[], 'T18: events');

-- T18-queued
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100020, '9784568650457', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100020, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds'),
  (100020, '00000000-0000-0000-0000-00000000b004', timestamptz '2026-11-01 09:00:00+09' + interval '2 seconds');
insert into public.reads (book_id, member_id, via) values
  (100020, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b004","role":"authenticated"}';
select lives_ok($$select public.mark_read_separately(100020)$$, 'T18-queued: 성공');
reset role;
select is(pg_temp.status(100020), 'READING', 'T18-queued: status');
select is(pg_temp.holder(100020), '모모', 'T18-queued: holder');
select is(pg_temp.pass_to(100020), null, 'T18-queued: passTo');
select is(pg_temp.queue(100020), array['두부']::text[], 'T18-queued: queue');
select is(pg_temp.readers(100020), array['보리:CIRCULATION', '콩이:SEPARATE']::text[], 'T18-queued: readers');
select is(pg_temp.events(100020), array['SEPARATE_READ']::text[], 'T18-queued: events');

-- T18-as-passTo
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100030, '9781177027238', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100030, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds'),
  (100030, '00000000-0000-0000-0000-00000000b004', timestamptz '2026-11-01 09:00:00+09' + interval '2 seconds');
insert into public.reads (book_id, member_id, via) values
  (100030, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100030, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.mark_read_separately(100030, date '2026-11-01')$$, 'T18-as-passTo: 성공');
reset role;
select is(pg_temp.status(100030), 'READY_TO_PASS', 'T18-as-passTo: status');
select is(pg_temp.holder(100030), '모모', 'T18-as-passTo: holder');
select is(pg_temp.pass_to(100030), '콩이', 'T18-as-passTo: passTo');
select is(pg_temp.queue(100030), array['콩이']::text[], 'T18-as-passTo: queue');
select is(pg_temp.readers(100030), array['보리:CIRCULATION', '모모:CIRCULATION', '두부:SEPARATE']::text[], 'T18-as-passTo: readers');
select is(pg_temp.events(100030), array['CANCEL', 'SEPARATE_READ']::text[], 'T18-as-passTo: events');

-- T18-as-passTo-holding
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100040, '9787522027174', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100040, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100040, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100040, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.mark_read_separately(100040)$$, 'T18-as-passTo-holding: 성공');
reset role;
select is(pg_temp.status(100040), 'HOLDING', 'T18-as-passTo-holding: status');
select is(pg_temp.holder(100040), '모모', 'T18-as-passTo-holding: holder');
select is(pg_temp.pass_to(100040), null, 'T18-as-passTo-holding: passTo');
select is(pg_temp.queue(100040), '{}'::text[], 'T18-as-passTo-holding: queue');
select is(pg_temp.readers(100040), array['보리:CIRCULATION', '모모:CIRCULATION', '두부:SEPARATE']::text[], 'T18-as-passTo-holding: readers');
select is(pg_temp.events(100040), array['CANCEL', 'SEPARATE_READ']::text[], 'T18-as-passTo-holding: events');

-- T18-as-passTo-home
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100050, '9787281935576', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100050, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100050, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.mark_read_separately(100050)$$, 'T18-as-passTo-home: 성공');
reset role;
select is(pg_temp.status(100050), 'AT_HOME', 'T18-as-passTo-home: status');
select is(pg_temp.holder(100050), '보리', 'T18-as-passTo-home: holder');
select is(pg_temp.pass_to(100050), null, 'T18-as-passTo-home: passTo');
select is(pg_temp.queue(100050), '{}'::text[], 'T18-as-passTo-home: queue');
select is(pg_temp.readers(100050), array['보리:CIRCULATION', '두부:SEPARATE']::text[], 'T18-as-passTo-home: readers');
select is(pg_temp.events(100050), array['CANCEL', 'SEPARATE_READ']::text[], 'T18-as-passTo-home: events');

-- T18-owner-returning
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100060, '9783243535058', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'RETURNING', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100060, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.mark_read_separately(100060)$$, 'T18-owner-returning: 성공');
reset role;
select is(pg_temp.status(100060), 'RETURNING', 'T18-owner-returning: status');
select is(pg_temp.holder(100060), '모모', 'T18-owner-returning: holder');
select is(pg_temp.pass_to(100060), '보리', 'T18-owner-returning: passTo');
select is(pg_temp.queue(100060), '{}'::text[], 'T18-owner-returning: queue');
select is(pg_temp.readers(100060), array['보리:SEPARATE', '모모:CIRCULATION']::text[], 'T18-owner-returning: readers');
select is(pg_temp.events(100060), array['SEPARATE_READ']::text[], 'T18-owner-returning: events');

-- deny-separate-isHolder
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100070, '9784735671719', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100070, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b002","role":"authenticated"}';
select throws_ok($$select public.mark_read_separately(100070)$$, 'P0001', 'error.isHolder', 'deny-separate-isHolder: error.isHolder');
reset role;
select is(pg_temp.status(100070), 'READING', 'deny-separate-isHolder 그대로: status');
select is(pg_temp.holder(100070), '모모', 'deny-separate-isHolder 그대로: holder');
select is(pg_temp.pass_to(100070), null, 'deny-separate-isHolder 그대로: passTo');
select is(pg_temp.queue(100070), '{}'::text[], 'deny-separate-isHolder 그대로: queue');
select is(pg_temp.readers(100070), array['보리:CIRCULATION']::text[], 'deny-separate-isHolder 그대로: readers');
select is(pg_temp.events(100070), '{}'::text[], 'deny-separate-isHolder 그대로: events');

-- deny-separate-alreadyRead
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100080, '9781181114214', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'HOLDING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100080, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100080, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select throws_ok($$select public.mark_read_separately(100080)$$, 'P0001', 'error.alreadyRead', 'deny-separate-alreadyRead: error.alreadyRead');
reset role;
select is(pg_temp.status(100080), 'HOLDING', 'deny-separate-alreadyRead 그대로: status');
select is(pg_temp.holder(100080), '모모', 'deny-separate-alreadyRead 그대로: holder');
select is(pg_temp.pass_to(100080), null, 'deny-separate-alreadyRead 그대로: passTo');
select is(pg_temp.queue(100080), '{}'::text[], 'deny-separate-alreadyRead 그대로: queue');
select is(pg_temp.readers(100080), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'deny-separate-alreadyRead 그대로: readers');
select is(pg_temp.events(100080), '{}'::text[], 'deny-separate-alreadyRead 그대로: events');

-- deny-separate-archived
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100090, '9781885377839', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'ARCHIVED', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100090, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select throws_ok($$select public.mark_read_separately(100090)$$, 'P0001', 'error.archived', 'deny-separate-archived: error.archived');
reset role;
select is(pg_temp.status(100090), 'ARCHIVED', 'deny-separate-archived 그대로: status');
select is(pg_temp.holder(100090), '보리', 'deny-separate-archived 그대로: holder');
select is(pg_temp.pass_to(100090), null, 'deny-separate-archived 그대로: passTo');
select is(pg_temp.queue(100090), '{}'::text[], 'deny-separate-archived 그대로: queue');
select is(pg_temp.readers(100090), array['보리:CIRCULATION']::text[], 'deny-separate-archived 그대로: readers');
select is(pg_temp.events(100090), '{}'::text[], 'deny-separate-archived 그대로: events');

-- deny-separate-futureDate
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100100, '9787013472847', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100100, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select throws_ok($$select public.mark_read_separately(100100, date '2999-01-01')$$, 'P0001', 'error.futureDate', 'deny-separate-futureDate: error.futureDate');
reset role;
select is(pg_temp.status(100100), 'READING', 'deny-separate-futureDate 그대로: status');
select is(pg_temp.holder(100100), '모모', 'deny-separate-futureDate 그대로: holder');
select is(pg_temp.pass_to(100100), null, 'deny-separate-futureDate 그대로: passTo');
select is(pg_temp.queue(100100), '{}'::text[], 'deny-separate-futureDate 그대로: queue');
select is(pg_temp.readers(100100), array['보리:CIRCULATION']::text[], 'deny-separate-futureDate 그대로: readers');
select is(pg_temp.events(100100), '{}'::text[], 'deny-separate-futureDate 그대로: events');

-- deny-pending-separate
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100110, '9787730146975', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100110, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b005","role":"authenticated"}';
select throws_ok($$select public.mark_read_separately(100110)$$, 'P0001', 'error.notActiveMember', 'deny-pending-separate: error.notActiveMember');
reset role;
select is(pg_temp.status(100110), 'READING', 'deny-pending-separate 그대로: status');
select is(pg_temp.holder(100110), '모모', 'deny-pending-separate 그대로: holder');
select is(pg_temp.pass_to(100110), null, 'deny-pending-separate 그대로: passTo');
select is(pg_temp.queue(100110), '{}'::text[], 'deny-pending-separate 그대로: queue');
select is(pg_temp.readers(100110), array['보리:CIRCULATION']::text[], 'deny-pending-separate 그대로: readers');
select is(pg_temp.events(100110), '{}'::text[], 'deny-pending-separate 그대로: events');

-- T18-owner-return-in-transit
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100120, '9788091490978', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'IN_TRANSIT', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100120, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.mark_read_separately(100120)$$, 'T18-owner-return-in-transit: 성공');
reset role;
select is(pg_temp.status(100120), 'IN_TRANSIT', 'T18-owner-return-in-transit: status');
select is(pg_temp.holder(100120), '모모', 'T18-owner-return-in-transit: holder');
select is(pg_temp.pass_to(100120), '보리', 'T18-owner-return-in-transit: passTo');
select is(pg_temp.queue(100120), '{}'::text[], 'T18-owner-return-in-transit: queue');
select is(pg_temp.readers(100120), array['보리:SEPARATE', '모모:CIRCULATION']::text[], 'T18-owner-return-in-transit: readers');
select is(pg_temp.events(100120), array['SEPARATE_READ']::text[], 'T18-owner-return-in-transit: events');

select * from finish();
rollback;
