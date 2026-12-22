-- 생성 파일: 직접 고치지 마세요.
-- 원본: apps/web/src/domain/scenarios/book-transitions.json
-- 다시 만들기: npm run gen:pgtap -- --actions <행동>
begin;
-- 시드(supabase/seed.sql)의 시험용 책이 있어도 빈 책 표에서 시작한다 (롤백되는 트랜잭션 안)
truncate public.books restart identity cascade;

select plan(192);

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


-- T7
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100010, '9788315115986', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'HOLDING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100010, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100010, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.request_book(100010)$$, 'T7: 성공');
reset role;
select is(pg_temp.status(100010), 'READY_TO_PASS', 'T7: status');
select is(pg_temp.holder(100010), '모모', 'T7: holder');
select is(pg_temp.pass_to(100010), '두부', 'T7: passTo');
select is(pg_temp.queue(100010), array['두부']::text[], 'T7: queue');
select is(pg_temp.readers(100010), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'T7: readers');
select is(pg_temp.events(100010), array['REQUEST']::text[], 'T7: events');

-- T7-owner-unread
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100020, '9787955500233', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'HOLDING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100020, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.request_book(100020)$$, 'T7-owner-unread: 성공');
reset role;
select is(pg_temp.status(100020), 'READY_TO_PASS', 'T7-owner-unread: status');
select is(pg_temp.holder(100020), '모모', 'T7-owner-unread: holder');
select is(pg_temp.pass_to(100020), '보리', 'T7-owner-unread: passTo');
select is(pg_temp.queue(100020), array['보리']::text[], 'T7-owner-unread: queue');
select is(pg_temp.readers(100020), array['모모:CIRCULATION']::text[], 'T7-owner-unread: readers');
select is(pg_temp.events(100020), array['REQUEST']::text[], 'T7-owner-unread: events');

-- T8
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100030, '9781074958119', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'AT_HOME', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100030, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.request_book(100030)$$, 'T8: 성공');
reset role;
select is(pg_temp.status(100030), 'READY_TO_PASS', 'T8: status');
select is(pg_temp.holder(100030), '보리', 'T8: holder');
select is(pg_temp.pass_to(100030), '두부', 'T8: passTo');
select is(pg_temp.queue(100030), array['두부']::text[], 'T8: queue');
select is(pg_temp.readers(100030), array['보리:CIRCULATION']::text[], 'T8: readers');
select is(pg_temp.events(100030), array['REQUEST']::text[], 'T8: events');

-- T8-lend-first
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100040, '9788109505107', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'AT_HOME', null, '00000000-0000-0000-0000-00000000b001');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.request_book(100040)$$, 'T8-lend-first: 성공');
reset role;
select is(pg_temp.status(100040), 'READY_TO_PASS', 'T8-lend-first: status');
select is(pg_temp.holder(100040), '보리', 'T8-lend-first: holder');
select is(pg_temp.pass_to(100040), '두부', 'T8-lend-first: passTo');
select is(pg_temp.queue(100040), array['두부']::text[], 'T8-lend-first: queue');
select is(pg_temp.readers(100040), '{}'::text[], 'T8-lend-first: readers');
select is(pg_temp.events(100040), array['REQUEST']::text[], 'T8-lend-first: events');

-- T8b
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100050, '9782538725158', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'AT_HOME', null, '00000000-0000-0000-0000-00000000b001');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.request_book(100050)$$, 'T8b: 성공');
reset role;
select is(pg_temp.status(100050), 'READING', 'T8b: status');
select is(pg_temp.holder(100050), '보리', 'T8b: holder');
select is(pg_temp.pass_to(100050), null, 'T8b: passTo');
select is(pg_temp.queue(100050), '{}'::text[], 'T8b: queue');
select is(pg_temp.readers(100050), '{}'::text[], 'T8b: readers');
select is(pg_temp.events(100050), array['REQUEST']::text[], 'T8b: events');

-- T9
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100060, '9782223276311', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'RETURNING', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100060, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100060, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.request_book(100060)$$, 'T9: 성공');
reset role;
select is(pg_temp.status(100060), 'READY_TO_PASS', 'T9: status');
select is(pg_temp.holder(100060), '모모', 'T9: holder');
select is(pg_temp.pass_to(100060), '두부', 'T9: passTo');
select is(pg_temp.queue(100060), array['두부']::text[], 'T9: queue');
select is(pg_temp.readers(100060), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'T9: readers');
select is(pg_temp.events(100060), array['REQUEST']::text[], 'T9: events');

-- T10
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100070, '9781645543829', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100070, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100070, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b004","role":"authenticated"}';
select lives_ok($$select public.request_book(100070)$$, 'T10: 성공');
reset role;
select is(pg_temp.status(100070), 'READING', 'T10: status');
select is(pg_temp.holder(100070), '모모', 'T10: holder');
select is(pg_temp.pass_to(100070), null, 'T10: passTo');
select is(pg_temp.queue(100070), array['두부', '콩이']::text[], 'T10: queue');
select is(pg_temp.readers(100070), array['보리:CIRCULATION']::text[], 'T10: readers');
select is(pg_temp.events(100070), array['REQUEST']::text[], 'T10: events');

-- T10-ready-to-pass
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100080, '9784673157990', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100080, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100080, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100080, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b004","role":"authenticated"}';
select lives_ok($$select public.request_book(100080)$$, 'T10-ready-to-pass: 성공');
reset role;
select is(pg_temp.status(100080), 'READY_TO_PASS', 'T10-ready-to-pass: status');
select is(pg_temp.holder(100080), '모모', 'T10-ready-to-pass: holder');
select is(pg_temp.pass_to(100080), '두부', 'T10-ready-to-pass: passTo');
select is(pg_temp.queue(100080), array['두부', '콩이']::text[], 'T10-ready-to-pass: queue');
select is(pg_temp.readers(100080), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'T10-ready-to-pass: readers');
select is(pg_temp.events(100080), array['REQUEST']::text[], 'T10-ready-to-pass: events');

-- T10-owner-unread
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100090, '9787159442116', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select lives_ok($$select public.request_book(100090)$$, 'T10-owner-unread: 성공');
reset role;
select is(pg_temp.status(100090), 'READING', 'T10-owner-unread: status');
select is(pg_temp.holder(100090), '모모', 'T10-owner-unread: holder');
select is(pg_temp.pass_to(100090), null, 'T10-owner-unread: passTo');
select is(pg_temp.queue(100090), array['보리']::text[], 'T10-owner-unread: queue');
select is(pg_temp.readers(100090), '{}'::text[], 'T10-owner-unread: readers');
select is(pg_temp.events(100090), array['REQUEST']::text[], 'T10-owner-unread: events');

-- T10-isbn-other-archived
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100100, '9782035717115', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100100, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100101, '9782035717115', '가상책', '00000000-0000-0000-0000-00000000b004', '00000000-0000-0000-0000-00000000b004', 'ARCHIVED', null, '00000000-0000-0000-0000-00000000b004');
insert into public.reads (book_id, member_id, via) values
  (100101, '00000000-0000-0000-0000-00000000b004', 'CIRCULATION'),
  (100101, '00000000-0000-0000-0000-00000000b003', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.request_book(100100)$$, 'T10-isbn-other-archived: 성공');
reset role;
select is(pg_temp.status(100100), 'READING', 'T10-isbn-other-archived: status');
select is(pg_temp.holder(100100), '모모', 'T10-isbn-other-archived: holder');
select is(pg_temp.pass_to(100100), null, 'T10-isbn-other-archived: passTo');
select is(pg_temp.queue(100100), array['두부']::text[], 'T10-isbn-other-archived: queue');
select is(pg_temp.readers(100100), array['보리:CIRCULATION']::text[], 'T10-isbn-other-archived: readers');
select is(pg_temp.events(100100), array['REQUEST']::text[], 'T10-isbn-other-archived: events');

-- isbn-null-not-same
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100110, null, '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100110, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100111, null, '가상책', '00000000-0000-0000-0000-00000000b004', '00000000-0000-0000-0000-00000000b004', 'AT_HOME', null, '00000000-0000-0000-0000-00000000b004');
insert into public.reads (book_id, member_id, via) values
  (100111, '00000000-0000-0000-0000-00000000b004', 'CIRCULATION'),
  (100111, '00000000-0000-0000-0000-00000000b003', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.request_book(100110)$$, 'isbn-null-not-same: 성공');
reset role;
select is(pg_temp.status(100110), 'READING', 'isbn-null-not-same: status');
select is(pg_temp.holder(100110), '모모', 'isbn-null-not-same: holder');
select is(pg_temp.pass_to(100110), null, 'isbn-null-not-same: passTo');
select is(pg_temp.queue(100110), array['두부']::text[], 'isbn-null-not-same: queue');
select is(pg_temp.readers(100110), array['보리:CIRCULATION']::text[], 'isbn-null-not-same: readers');
select is(pg_temp.events(100110), array['REQUEST']::text[], 'isbn-null-not-same: events');

-- deny-request-alreadyRead
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100120, '9782455903795', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100120, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100120, '00000000-0000-0000-0000-00000000b003', 'SEPARATE');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select throws_ok($$select public.request_book(100120)$$, 'P0001', 'error.alreadyRead', 'deny-request-alreadyRead: error.alreadyRead');
reset role;
select is(pg_temp.status(100120), 'READING', 'deny-request-alreadyRead 그대로: status');
select is(pg_temp.holder(100120), '모모', 'deny-request-alreadyRead 그대로: holder');
select is(pg_temp.pass_to(100120), null, 'deny-request-alreadyRead 그대로: passTo');
select is(pg_temp.queue(100120), '{}'::text[], 'deny-request-alreadyRead 그대로: queue');
select is(pg_temp.readers(100120), array['보리:CIRCULATION', '두부:SEPARATE']::text[], 'deny-request-alreadyRead 그대로: readers');
select is(pg_temp.events(100120), '{}'::text[], 'deny-request-alreadyRead 그대로: events');

-- deny-request-owner-alreadyRead
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100130, '9782976459989', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'AT_HOME', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100130, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select throws_ok($$select public.request_book(100130)$$, 'P0001', 'error.alreadyRead', 'deny-request-owner-alreadyRead: error.alreadyRead');
reset role;
select is(pg_temp.status(100130), 'AT_HOME', 'deny-request-owner-alreadyRead 그대로: status');
select is(pg_temp.holder(100130), '보리', 'deny-request-owner-alreadyRead 그대로: holder');
select is(pg_temp.pass_to(100130), null, 'deny-request-owner-alreadyRead 그대로: passTo');
select is(pg_temp.queue(100130), '{}'::text[], 'deny-request-owner-alreadyRead 그대로: queue');
select is(pg_temp.readers(100130), array['보리:CIRCULATION']::text[], 'deny-request-owner-alreadyRead 그대로: readers');
select is(pg_temp.events(100130), '{}'::text[], 'deny-request-owner-alreadyRead 그대로: events');

-- deny-request-holder
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100140, '9784831125142', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100140, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b002","role":"authenticated"}';
select throws_ok($$select public.request_book(100140)$$, 'P0001', 'error.isHolder', 'deny-request-holder: error.isHolder');
reset role;
select is(pg_temp.status(100140), 'READING', 'deny-request-holder 그대로: status');
select is(pg_temp.holder(100140), '모모', 'deny-request-holder 그대로: holder');
select is(pg_temp.pass_to(100140), null, 'deny-request-holder 그대로: passTo');
select is(pg_temp.queue(100140), '{}'::text[], 'deny-request-holder 그대로: queue');
select is(pg_temp.readers(100140), array['보리:CIRCULATION']::text[], 'deny-request-holder 그대로: readers');
select is(pg_temp.events(100140), '{}'::text[], 'deny-request-holder 그대로: events');

-- deny-request-alreadyQueued
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100150, '9785260630566', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100150, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100150, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select throws_ok($$select public.request_book(100150)$$, 'P0001', 'error.alreadyQueued', 'deny-request-alreadyQueued: error.alreadyQueued');
reset role;
select is(pg_temp.status(100150), 'READING', 'deny-request-alreadyQueued 그대로: status');
select is(pg_temp.holder(100150), '모모', 'deny-request-alreadyQueued 그대로: holder');
select is(pg_temp.pass_to(100150), null, 'deny-request-alreadyQueued 그대로: passTo');
select is(pg_temp.queue(100150), array['두부']::text[], 'deny-request-alreadyQueued 그대로: queue');
select is(pg_temp.readers(100150), array['보리:CIRCULATION']::text[], 'deny-request-alreadyQueued 그대로: readers');
select is(pg_temp.events(100150), '{}'::text[], 'deny-request-alreadyQueued 그대로: events');

-- deny-request-alreadyPassTo
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100160, '9782672715317', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b001');
insert into public.requests (book_id, member_id, requested_at) values
  (100160, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
insert into public.reads (book_id, member_id, via) values
  (100160, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100160, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select throws_ok($$select public.request_book(100160)$$, 'P0001', 'error.alreadyQueued', 'deny-request-alreadyPassTo: error.alreadyQueued');
reset role;
select is(pg_temp.status(100160), 'READY_TO_PASS', 'deny-request-alreadyPassTo 그대로: status');
select is(pg_temp.holder(100160), '모모', 'deny-request-alreadyPassTo 그대로: holder');
select is(pg_temp.pass_to(100160), '두부', 'deny-request-alreadyPassTo 그대로: passTo');
select is(pg_temp.queue(100160), array['두부']::text[], 'deny-request-alreadyPassTo 그대로: queue');
select is(pg_temp.readers(100160), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'deny-request-alreadyPassTo 그대로: readers');
select is(pg_temp.events(100160), '{}'::text[], 'deny-request-alreadyPassTo 그대로: events');

-- deny-request-owner-returning
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100170, '9788388015612', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'RETURNING', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100170, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';
select throws_ok($$select public.request_book(100170)$$, 'P0001', 'error.alreadyQueued', 'deny-request-owner-returning: error.alreadyQueued');
reset role;
select is(pg_temp.status(100170), 'RETURNING', 'deny-request-owner-returning 그대로: status');
select is(pg_temp.holder(100170), '모모', 'deny-request-owner-returning 그대로: holder');
select is(pg_temp.pass_to(100170), '보리', 'deny-request-owner-returning 그대로: passTo');
select is(pg_temp.queue(100170), '{}'::text[], 'deny-request-owner-returning 그대로: queue');
select is(pg_temp.readers(100170), array['모모:CIRCULATION']::text[], 'deny-request-owner-returning 그대로: readers');
select is(pg_temp.events(100170), '{}'::text[], 'deny-request-owner-returning 그대로: events');

-- deny-request-archived
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100180, '9787125135074', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'ARCHIVED', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100180, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select throws_ok($$select public.request_book(100180)$$, 'P0001', 'error.archived', 'deny-request-archived: error.archived');
reset role;
select is(pg_temp.status(100180), 'ARCHIVED', 'deny-request-archived 그대로: status');
select is(pg_temp.holder(100180), '보리', 'deny-request-archived 그대로: holder');
select is(pg_temp.pass_to(100180), null, 'deny-request-archived 그대로: passTo');
select is(pg_temp.queue(100180), '{}'::text[], 'deny-request-archived 그대로: queue');
select is(pg_temp.readers(100180), array['보리:CIRCULATION']::text[], 'deny-request-archived 그대로: readers');
select is(pg_temp.events(100180), '{}'::text[], 'deny-request-archived 그대로: events');

-- deny-request-sameIsbn-read
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100190, '9783316196411', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100190, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100191, '9783316196411', '가상책', '00000000-0000-0000-0000-00000000b004', '00000000-0000-0000-0000-00000000b004', 'AT_HOME', null, '00000000-0000-0000-0000-00000000b004');
insert into public.reads (book_id, member_id, via) values
  (100191, '00000000-0000-0000-0000-00000000b004', 'CIRCULATION'),
  (100191, '00000000-0000-0000-0000-00000000b003', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select throws_ok($$select public.request_book(100190)$$, 'P0001', 'error.sameIsbnBusy', 'deny-request-sameIsbn-read: error.sameIsbnBusy');
reset role;
select is(pg_temp.status(100190), 'READING', 'deny-request-sameIsbn-read 그대로: status');
select is(pg_temp.holder(100190), '모모', 'deny-request-sameIsbn-read 그대로: holder');
select is(pg_temp.pass_to(100190), null, 'deny-request-sameIsbn-read 그대로: passTo');
select is(pg_temp.queue(100190), '{}'::text[], 'deny-request-sameIsbn-read 그대로: queue');
select is(pg_temp.readers(100190), array['보리:CIRCULATION']::text[], 'deny-request-sameIsbn-read 그대로: readers');
select is(pg_temp.events(100190), '{}'::text[], 'deny-request-sameIsbn-read 그대로: events');
select is(pg_temp.status(100191), 'AT_HOME', 'deny-request-sameIsbn-read 그대로 B: status');
select is(pg_temp.holder(100191), '콩이', 'deny-request-sameIsbn-read 그대로 B: holder');
select is(pg_temp.pass_to(100191), null, 'deny-request-sameIsbn-read 그대로 B: passTo');
select is(pg_temp.queue(100191), '{}'::text[], 'deny-request-sameIsbn-read 그대로 B: queue');
select is(pg_temp.readers(100191), array['두부:CIRCULATION', '콩이:CIRCULATION']::text[], 'deny-request-sameIsbn-read 그대로 B: readers');
select is(pg_temp.events(100191), '{}'::text[], 'deny-request-sameIsbn-read 그대로 B: events');

-- deny-request-sameIsbn-holder
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100200, '9788942147579', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100200, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100201, '9788942147579', '가상책', '00000000-0000-0000-0000-00000000b004', '00000000-0000-0000-0000-00000000b003', 'READING', null, '00000000-0000-0000-0000-00000000b004');
insert into public.reads (book_id, member_id, via) values
  (100201, '00000000-0000-0000-0000-00000000b004', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select throws_ok($$select public.request_book(100200)$$, 'P0001', 'error.sameIsbnBusy', 'deny-request-sameIsbn-holder: error.sameIsbnBusy');
reset role;
select is(pg_temp.status(100200), 'READING', 'deny-request-sameIsbn-holder 그대로: status');
select is(pg_temp.holder(100200), '모모', 'deny-request-sameIsbn-holder 그대로: holder');
select is(pg_temp.pass_to(100200), null, 'deny-request-sameIsbn-holder 그대로: passTo');
select is(pg_temp.queue(100200), '{}'::text[], 'deny-request-sameIsbn-holder 그대로: queue');
select is(pg_temp.readers(100200), array['보리:CIRCULATION']::text[], 'deny-request-sameIsbn-holder 그대로: readers');
select is(pg_temp.events(100200), '{}'::text[], 'deny-request-sameIsbn-holder 그대로: events');
select is(pg_temp.status(100201), 'READING', 'deny-request-sameIsbn-holder 그대로 B: status');
select is(pg_temp.holder(100201), '두부', 'deny-request-sameIsbn-holder 그대로 B: holder');
select is(pg_temp.pass_to(100201), null, 'deny-request-sameIsbn-holder 그대로 B: passTo');
select is(pg_temp.queue(100201), '{}'::text[], 'deny-request-sameIsbn-holder 그대로 B: queue');
select is(pg_temp.readers(100201), array['콩이:CIRCULATION']::text[], 'deny-request-sameIsbn-holder 그대로 B: readers');
select is(pg_temp.events(100201), '{}'::text[], 'deny-request-sameIsbn-holder 그대로 B: events');

-- deny-request-sameIsbn-queued
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100210, '9780605457356', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100210, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100211, '9780605457356', '가상책', '00000000-0000-0000-0000-00000000b004', '00000000-0000-0000-0000-00000000b004', 'READING', null, '00000000-0000-0000-0000-00000000b004');
insert into public.requests (book_id, member_id, requested_at) values
  (100211, '00000000-0000-0000-0000-00000000b003', timestamptz '2026-11-01 09:00:00+09' + interval '1 seconds');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select throws_ok($$select public.request_book(100210)$$, 'P0001', 'error.sameIsbnBusy', 'deny-request-sameIsbn-queued: error.sameIsbnBusy');
reset role;
select is(pg_temp.status(100210), 'READING', 'deny-request-sameIsbn-queued 그대로: status');
select is(pg_temp.holder(100210), '모모', 'deny-request-sameIsbn-queued 그대로: holder');
select is(pg_temp.pass_to(100210), null, 'deny-request-sameIsbn-queued 그대로: passTo');
select is(pg_temp.queue(100210), '{}'::text[], 'deny-request-sameIsbn-queued 그대로: queue');
select is(pg_temp.readers(100210), array['보리:CIRCULATION']::text[], 'deny-request-sameIsbn-queued 그대로: readers');
select is(pg_temp.events(100210), '{}'::text[], 'deny-request-sameIsbn-queued 그대로: events');
select is(pg_temp.status(100211), 'READING', 'deny-request-sameIsbn-queued 그대로 B: status');
select is(pg_temp.holder(100211), '콩이', 'deny-request-sameIsbn-queued 그대로 B: holder');
select is(pg_temp.pass_to(100211), null, 'deny-request-sameIsbn-queued 그대로 B: passTo');
select is(pg_temp.queue(100211), array['두부']::text[], 'deny-request-sameIsbn-queued 그대로 B: queue');
select is(pg_temp.readers(100211), '{}'::text[], 'deny-request-sameIsbn-queued 그대로 B: readers');
select is(pg_temp.events(100211), '{}'::text[], 'deny-request-sameIsbn-queued 그대로 B: events');

-- deny-request-sameIsbn-passTo
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100220, '9784279238880', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'READING', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100220, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100221, '9784279238880', '가상책', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b004', 'RETURNING', '00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000b003');
insert into public.reads (book_id, member_id, via) values
  (100221, '00000000-0000-0000-0000-00000000b004', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select throws_ok($$select public.request_book(100220)$$, 'P0001', 'error.sameIsbnBusy', 'deny-request-sameIsbn-passTo: error.sameIsbnBusy');
reset role;
select is(pg_temp.status(100220), 'READING', 'deny-request-sameIsbn-passTo 그대로: status');
select is(pg_temp.holder(100220), '모모', 'deny-request-sameIsbn-passTo 그대로: holder');
select is(pg_temp.pass_to(100220), null, 'deny-request-sameIsbn-passTo 그대로: passTo');
select is(pg_temp.queue(100220), '{}'::text[], 'deny-request-sameIsbn-passTo 그대로: queue');
select is(pg_temp.readers(100220), array['보리:CIRCULATION']::text[], 'deny-request-sameIsbn-passTo 그대로: readers');
select is(pg_temp.events(100220), '{}'::text[], 'deny-request-sameIsbn-passTo 그대로: events');
select is(pg_temp.status(100221), 'RETURNING', 'deny-request-sameIsbn-passTo 그대로 B: status');
select is(pg_temp.holder(100221), '콩이', 'deny-request-sameIsbn-passTo 그대로 B: holder');
select is(pg_temp.pass_to(100221), '두부', 'deny-request-sameIsbn-passTo 그대로 B: passTo');
select is(pg_temp.queue(100221), '{}'::text[], 'deny-request-sameIsbn-passTo 그대로 B: queue');
select is(pg_temp.readers(100221), array['콩이:CIRCULATION']::text[], 'deny-request-sameIsbn-passTo 그대로 B: readers');
select is(pg_temp.events(100221), '{}'::text[], 'deny-request-sameIsbn-passTo 그대로 B: events');

-- deny-pending-request
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100230, '9782453345595', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001', 'AT_HOME', null, '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100230, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b005","role":"authenticated"}';
select throws_ok($$select public.request_book(100230)$$, 'P0001', 'error.notActiveMember', 'deny-pending-request: error.notActiveMember');
reset role;
select is(pg_temp.status(100230), 'AT_HOME', 'deny-pending-request 그대로: status');
select is(pg_temp.holder(100230), '보리', 'deny-pending-request 그대로: holder');
select is(pg_temp.pass_to(100230), null, 'deny-pending-request 그대로: passTo');
select is(pg_temp.queue(100230), '{}'::text[], 'deny-pending-request 그대로: queue');
select is(pg_temp.readers(100230), array['보리:CIRCULATION']::text[], 'deny-pending-request 그대로: readers');
select is(pg_temp.events(100230), '{}'::text[], 'deny-pending-request 그대로: events');

-- T10-return-in-transit
insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (100240, '9788822415823', '가상책', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b002', 'IN_TRANSIT', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b001');
insert into public.reads (book_id, member_id, via) values
  (100240, '00000000-0000-0000-0000-00000000b001', 'CIRCULATION'),
  (100240, '00000000-0000-0000-0000-00000000b002', 'CIRCULATION');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';
select lives_ok($$select public.request_book(100240)$$, 'T10-return-in-transit: 성공');
reset role;
select is(pg_temp.status(100240), 'IN_TRANSIT', 'T10-return-in-transit: status');
select is(pg_temp.holder(100240), '모모', 'T10-return-in-transit: holder');
select is(pg_temp.pass_to(100240), '보리', 'T10-return-in-transit: passTo');
select is(pg_temp.queue(100240), array['두부']::text[], 'T10-return-in-transit: queue');
select is(pg_temp.readers(100240), array['보리:CIRCULATION', '모모:CIRCULATION']::text[], 'T10-return-in-transit: readers');
select is(pg_temp.events(100240), array['REQUEST']::text[], 'T10-return-in-transit: events');

select * from finish();
rollback;
