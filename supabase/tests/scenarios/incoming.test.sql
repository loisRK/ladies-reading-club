-- 생성 파일: 직접 고치지 마세요.
-- 원본: apps/web/src/domain/scenarios/incoming-cases.json
-- 다시 만들기: npm run gen:pgtap
begin;

select plan(7);

-- 가상 멤버 5명 (가입 트리거가 pending 멤버를 만든다 → active로)
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000c001', 'incoming-c001@example.com', '{"full_name":"보리"}'),
  ('00000000-0000-0000-0000-00000000c002', 'incoming-c002@example.com', '{"full_name":"모모"}'),
  ('00000000-0000-0000-0000-00000000c003', 'incoming-c003@example.com', '{"full_name":"두부"}'),
  ('00000000-0000-0000-0000-00000000c004', 'incoming-c004@example.com', '{"full_name":"콩이"}'),
  ('00000000-0000-0000-0000-00000000c005', 'incoming-c005@example.com', '{"full_name":"밤톨"}');
update public.members set status = 'active'
  where id in ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-00000000c003', '00000000-0000-0000-0000-00000000c004', '00000000-0000-0000-0000-00000000c005');

-- 읽는 중인데 받을 사람이 있는 책(표의 오탐 사례)은 평소엔 막혀 있으므로 이 시험 안에서만 검사를 푼다 (rollback으로 되돌아감)
alter table public.books drop constraint pass_to_matches_status;

-- ready-to-pass-mine
insert into public.books (title, owner_id, holder_id, status, pass_to_id, created_by) values
  ('가상책1', '00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-00000000c002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000c002');
select is(public.incoming_count('00000000-0000-0000-0000-00000000c001'), 1, 'ready-to-pass-mine');
delete from public.books;

-- in-transit-mine
insert into public.books (title, owner_id, holder_id, status, pass_to_id, created_by) values
  ('가상책1', '00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-00000000c002', 'IN_TRANSIT', '00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000c002');
select is(public.incoming_count('00000000-0000-0000-0000-00000000c001'), 1, 'in-transit-mine');
delete from public.books;

-- returning-mine
insert into public.books (title, owner_id, holder_id, status, pass_to_id, created_by) values
  ('가상책1', '00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000c002', 'RETURNING', '00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000c001');
select is(public.incoming_count('00000000-0000-0000-0000-00000000c001'), 1, 'returning-mine');
delete from public.books;

-- reading-with-passto-mine
insert into public.books (title, owner_id, holder_id, status, pass_to_id, created_by) values
  ('가상책1', '00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-00000000c002', 'READING', '00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000c002');
select is(public.incoming_count('00000000-0000-0000-0000-00000000c001'), 0, 'reading-with-passto-mine');
delete from public.books;

-- holding
insert into public.books (title, owner_id, holder_id, status, pass_to_id, created_by) values
  ('가상책1', '00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-00000000c002', 'HOLDING', null, '00000000-0000-0000-0000-00000000c002');
select is(public.incoming_count('00000000-0000-0000-0000-00000000c001'), 0, 'holding');
delete from public.books;

-- others-incoming
insert into public.books (title, owner_id, holder_id, status, pass_to_id, created_by) values
  ('가상책1', '00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-00000000c002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000c003', '00000000-0000-0000-0000-00000000c002');
select is(public.incoming_count('00000000-0000-0000-0000-00000000c001'), 0, 'others-incoming');
delete from public.books;

-- mixed
insert into public.books (title, owner_id, holder_id, status, pass_to_id, created_by) values
  ('가상책1', '00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-00000000c002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000c002');
insert into public.books (title, owner_id, holder_id, status, pass_to_id, created_by) values
  ('가상책2', '00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000c002', 'RETURNING', '00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000c001');
insert into public.books (title, owner_id, holder_id, status, pass_to_id, created_by) values
  ('가상책3', '00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-00000000c002', 'READING', '00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000c002');
insert into public.books (title, owner_id, holder_id, status, pass_to_id, created_by) values
  ('가상책4', '00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-00000000c002', 'READY_TO_PASS', '00000000-0000-0000-0000-00000000c003', '00000000-0000-0000-0000-00000000c002');
select is(public.incoming_count('00000000-0000-0000-0000-00000000c001'), 2, 'mixed');
delete from public.books;

select * from finish();
rollback;
