-- 생성 파일: 직접 고치지 마세요.
-- 원본: apps/web/src/domain/scenarios/book-info-cases.json
-- 다시 만들기: npm run gen:pgtap
begin;
-- 시드(supabase/seed.sql)의 시험용 책이 있어도 빈 책 표에서 시작한다 (롤백되는 트랜잭션 안)
truncate public.books restart identity cascade;

select plan(13);

-- 가상 유저 보리 (가입 트리거가 pending 멤버를 만들므로 active로 올린다)
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000b002', 'book-info-b002@example.com', '{"full_name":"보리"}');
update public.members set status = 'active' where id = '00000000-0000-0000-0000-00000000b002';

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b002","role":"authenticated"}';

-- 책 1권 (보리가 주인)
select public.register_book('9788982819278', '고래', '천명관', '문학동네', null, '00000000-0000-0000-0000-00000000b002', 'ALREADY_READ');

select lives_ok($$select public.update_book_info((select id from public.books limit 1), '고래', '천명관', '문학동네', '')$$, 'title-ok: 저장됨');
select throws_ok($$select public.update_book_info((select id from public.books limit 1), '  ', '', '', '')$$, 'P0001', 'error.badBookInfo', 'title-empty-after-trim: title 거부');
select lives_ok($$select public.update_book_info((select id from public.books limit 1), 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '', '', '')$$, 'title-200: 저장됨');
select throws_ok($$select public.update_book_info((select id from public.books limit 1), 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '', '', '')$$, 'P0001', 'error.badBookInfo', 'title-201: title 거부');
select lives_ok($$select public.update_book_info((select id from public.books limit 1), '고래', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '', '')$$, 'author-100: 저장됨');
select throws_ok($$select public.update_book_info((select id from public.books limit 1), '고래', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '', '')$$, 'P0001', 'error.badBookInfo', 'author-101: author 거부');
select throws_ok($$select public.update_book_info((select id from public.books limit 1), '고래', '', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '')$$, 'P0001', 'error.badBookInfo', 'publisher-101: publisher 거부');
select lives_ok($$select public.update_book_info((select id from public.books limit 1), '고래', '', '', 'https://example.com/cover.jpg')$$, 'cover-https: 저장됨');
select throws_ok($$select public.update_book_info((select id from public.books limit 1), '고래', '', '', 'http://example.com/cover.jpg')$$, 'P0001', 'error.badBookInfo', 'cover-http: coverUrl 거부');
select throws_ok($$select public.update_book_info((select id from public.books limit 1), '고래', '', '', 'https://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')$$, 'P0001', 'error.badBookInfo', 'cover-501: coverUrl 거부');
select lives_ok($$select public.update_book_info((select id from public.books limit 1), '고래', '', '', '')$$, 'cover-empty: 저장됨');
select lives_ok($$select public.update_book_info((select id from public.books limit 1), '가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가', '', '', '')$$, 'korean-title-200: 저장됨');
select lives_ok($$select public.update_book_info((select id from public.books limit 1), '0 영 ZERO 零', '', '', '')$$, 'zero-title: 저장됨');

select * from finish();
rollback;
