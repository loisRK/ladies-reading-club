-- 생성 파일: 직접 고치지 마세요.
-- 원본: apps/web/src/domain/scenarios/book-info-cases.json
-- 다시 만들기: npm run gen:pgtap
begin;
truncate public.books restart identity cascade;

select plan(19);

-- 가상 유저 보리 (가입 트리거가 pending 멤버를 만들므로 active로 올린다)
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000b002', 'register-info-b002@example.com', '{"full_name":"보리"}');
update public.members set status = 'active' where id = '00000000-0000-0000-0000-00000000b002';

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b002","role":"authenticated"}';

select lives_ok($$select public.register_book(null, '고래', '천명관', '문학동네', '', '00000000-0000-0000-0000-00000000b002', 'READ_NOW')$$, 'title-ok: 저장됨');
select throws_ok($$select public.register_book(null, '  ', '', '', '', '00000000-0000-0000-0000-00000000b002', 'READ_NOW')$$, 'P0001', 'error.badState', 'title-empty-after-trim: title 거부');
select lives_ok($$select public.register_book(null, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '', '', '', '00000000-0000-0000-0000-00000000b002', 'READ_NOW')$$, 'title-200: 저장됨');
select throws_ok($$select public.register_book(null, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '', '', '', '00000000-0000-0000-0000-00000000b002', 'READ_NOW')$$, 'P0001', 'error.badBookInfo', 'title-201: title 거부');
select lives_ok($$select public.register_book(null, '고래', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '', '', '00000000-0000-0000-0000-00000000b002', 'READ_NOW')$$, 'author-100: 저장됨');
select throws_ok($$select public.register_book(null, '고래', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '', '', '00000000-0000-0000-0000-00000000b002', 'READ_NOW')$$, 'P0001', 'error.badBookInfo', 'author-101: author 거부');
select throws_ok($$select public.register_book(null, '고래', '', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '', '00000000-0000-0000-0000-00000000b002', 'READ_NOW')$$, 'P0001', 'error.badBookInfo', 'publisher-101: publisher 거부');
select lives_ok($$select public.register_book(null, '고래', '', '', 'https://example.com/cover.jpg', '00000000-0000-0000-0000-00000000b002', 'READ_NOW')$$, 'cover-https: 저장됨');
select throws_ok($$select public.register_book(null, '고래', '', '', 'http://example.com/cover.jpg', '00000000-0000-0000-0000-00000000b002', 'READ_NOW')$$, 'P0001', 'error.badBookInfo', 'cover-http: coverUrl 거부');
select throws_ok($$select public.register_book(null, '고래', '', '', 'https://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '00000000-0000-0000-0000-00000000b002', 'READ_NOW')$$, 'P0001', 'error.badBookInfo', 'cover-501: coverUrl 거부');
select lives_ok($$select public.register_book(null, '고래', '', '', '', '00000000-0000-0000-0000-00000000b002', 'READ_NOW')$$, 'cover-empty: 저장됨');
select lives_ok($$select public.register_book(null, '가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가', '', '', '', '00000000-0000-0000-0000-00000000b002', 'READ_NOW')$$, 'korean-title-200: 저장됨');
select lives_ok($$select public.register_book(null, '0 영 ZERO 零', '', '', '', '00000000-0000-0000-0000-00000000b002', 'READ_NOW')$$, 'zero-title: 저장됨');
select lives_ok($$select public.register_book('9788982819278', '고래', '', '', '', '00000000-0000-0000-0000-00000000b002', 'READ_NOW')$$, 'isbn-ok: 저장됨');
select lives_ok($$select public.register_book(' 9788982819278 ', '고래', '', '', '', '00000000-0000-0000-0000-00000000b002', 'READ_NOW')$$, 'isbn-trim: 저장됨');
select lives_ok($$select public.register_book('', '고래', '', '', '', '00000000-0000-0000-0000-00000000b002', 'READ_NOW')$$, 'isbn-empty: 저장됨');
select throws_ok($$select public.register_book('978898281927', '고래', '', '', '', '00000000-0000-0000-0000-00000000b002', 'READ_NOW')$$, 'P0001', 'error.badBookInfo', 'isbn-12: isbn 거부');
select throws_ok($$select public.register_book('978-89-8281-927-8', '고래', '', '', '', '00000000-0000-0000-0000-00000000b002', 'READ_NOW')$$, 'P0001', 'error.badBookInfo', 'isbn-dash: isbn 거부');
select throws_ok($$select public.register_book('978898281927X', '고래', '', '', '', '00000000-0000-0000-0000-00000000b002', 'READ_NOW')$$, 'P0001', 'error.badBookInfo', 'isbn-x: isbn 거부');

select * from finish();
rollback;
