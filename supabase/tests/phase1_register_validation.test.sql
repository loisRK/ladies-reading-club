-- 1단계-3b: register_book 값 검증 (0016). 경계값 표는 scenarios/registerInfo.test.sql, 여기는 저장값·부작용.
begin;
truncate public.books restart identity cascade;
select plan(8);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000b003', 'register-val-b003@example.com', '{"full_name":"보리"}');
update public.members set status = 'active' where id = '00000000-0000-0000-0000-00000000b003';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b003","role":"authenticated"}';

select lives_ok($$select public.register_book(' 9788982819278 ', ' 고래 ', '', ' 문학동네 ', '', '00000000-0000-0000-0000-00000000b003', 'ALREADY_READ')$$, '공백 낀 값도 등록됨');
select is((select isbn from public.books), '9788982819278', 'isbn 공백 제거');
select is((select title from public.books), '고래', '제목 공백 제거');
select ok((select author is null and cover_url is null from public.books), '빈 저자·표지는 null');
select is((select publisher from public.books), '문학동네', '출판사 공백 제거');

select throws_ok($$select public.register_book(null, '고래', null, null, 'http://example.com/c.jpg', '00000000-0000-0000-0000-00000000b003', 'READ_NOW')$$, 'P0001', 'error.badBookInfo', 'http 표지 거부');
select is((select count(*)::int from public.books), 1, '거부돼도 책 행이 늘지 않음');
select is((select count(*)::int from public.events), 1, '거부돼도 events가 늘지 않음');

select * from finish();
rollback;
