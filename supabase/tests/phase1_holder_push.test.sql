-- 0023: 가진 사람 바꾸기(set_book_holder) 알림 — 바로 보낼 차례가 되면 새로 가진 사람에게 book_requested
begin;
truncate public.books restart identity cascade;
truncate public.push_outbox restart identity;
select plan(6);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000e1', 'bori.hold@example.com', '{"full_name":"보리"}'),
  ('00000000-0000-0000-0000-0000000000e2', 'momo.hold@example.com', '{"full_name":"모모"}'),
  ('00000000-0000-0000-0000-0000000000e3', 'dubu.hold@example.com', '{"full_name":"두부"}');
update public.members set status = 'active' where id::text like '00000000-0000-0000-0000-0000000000e%';

-- 보리 책, 두부가 신청해 보리가 보낼 차례 (등록·신청 알림은 지우고 시작)
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}';
select public.register_book(null, '고래', null, null, null, '00000000-0000-0000-0000-0000000000e1', 'ALREADY_READ');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000e3","role":"authenticated"}';
select public.request_book(1);
reset role;
delete from public.push_outbox;

-- 1. 실제로는 모모가 다 읽고 갖고 있음 → 모모에게 "두부가 신청했어요"
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}';
select lives_ok($$select public.set_book_holder(1, '00000000-0000-0000-0000-0000000000e2', true)$$, '보리가 가진 사람을 모모로');
reset role;
select is((select count(*)::int from public.push_outbox), 1, '알림 하나');
select is((select pg_temp_x.kind from (select kind::text from public.push_outbox) pg_temp_x), 'book_requested', '종류: 보낼 차례 알림');
select is((select recipient_id from public.push_outbox), '00000000-0000-0000-0000-0000000000e2'::uuid, '받는 사람: 새로 가진 모모');
select is((select params ->> 'to' from public.push_outbox), '두부', '누구에게 보낼지: 두부');

-- 2. 읽는 중으로 바꾸면(보낼 차례 아님) 알림 없음
delete from public.push_outbox;
set local role authenticated;
select public.set_book_holder(1, '00000000-0000-0000-0000-0000000000e1', false);
reset role;
select is((select count(*)::int from public.push_outbox), 0, '읽는 중이면 알림 없음');

select * from finish();
rollback;
