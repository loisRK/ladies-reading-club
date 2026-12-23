-- 직접 입력한 책에 검색 결과(ISBN·출판사·표지)를 채운다 — 주인만, ISBN 없는 책만, EDIT 이벤트
begin;
truncate public.books restart identity cascade;
select plan(14);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000f1', 'bori.fill@example.com', '{"full_name":"보리"}'),
  ('00000000-0000-0000-0000-0000000000f2', 'momo.fill@example.com', '{"full_name":"모모"}'),
  ('00000000-0000-0000-0000-0000000000f3', 'dubu.fill@example.com', '{"full_name":"두부"}');
update public.members set status = 'active' where id in
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f2');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated"}';
-- 1번: 직접 입력(ISBN·출판사·표지 없음), 2번: 검색 등록(ISBN 있음), 3번: 직접 입력 후 모임에서 뺌
select public.register_book(null, '고래', '천명관', null, null, '00000000-0000-0000-0000-0000000000f1', 'ALREADY_READ');
select public.register_book('9791194413394', '궤도', '서맨사 하비', '서해문집', null, '00000000-0000-0000-0000-0000000000f1', 'ALREADY_READ');
select public.register_book(null, '주와 연', '청예', null, null, '00000000-0000-0000-0000-0000000000f1', 'ALREADY_READ');
select public.archive_book(3);

-- 1. 주인 성공: ISBN·출판사·표지가 채워지고 제목·저자는 그대로
select lives_ok($$select public.fill_book_info(1, '9788982819278', ' 문학동네 ', 'https://example.com/whale.jpg')$$, '주인이 채움');
select is((select isbn || '|' || title || '|' || author || '|' || publisher || '|' || cover_url from public.books where id = 1),
          '9788982819278|고래|천명관|문학동네|https://example.com/whale.jpg', 'ISBN·출판사·표지 채움, 제목·저자 그대로');

-- 2. EDIT 이벤트, changes에 isbn
select is((select count(*)::int from public.events where type = 'EDIT' and book_id = 1), 1, 'EDIT 이벤트 1개');
select is((select payload -> 'changes' -> 'isbn' ->> 'after' from public.events where type = 'EDIT' and book_id = 1),
          '9788982819278', 'changes.isbn.after');
select is((select (payload -> 'changes' -> 'isbn') ? 'before' from public.events where type = 'EDIT' and book_id = 1), true, 'changes.isbn.before 있음(null)');

-- 3. 이미 ISBN이 있으면 거부 (방금 채운 책도, 검색으로 등록한 책도)
select throws_ok($$select public.fill_book_info(1, '9788954682152', null, null)$$, 'P0001', 'error.hasIsbn', '채운 책은 다시 못 채움');
select throws_ok($$select public.fill_book_info(2, '9788954682152', null, null)$$, 'P0001', 'error.hasIsbn', '검색 등록 책은 거부');

-- 4. 결과에 출판사·표지가 없으면 원래 값을 지우지 않는다
reset role;
update public.books set isbn = null, publisher = '내가 적은 출판사', cover_url = null where id = 1;
set local role authenticated;
select lives_ok($$select public.fill_book_info(1, '9788982819278', null, null)$$, '출판사·표지 없는 결과');
select is((select publisher || '|' || coalesce(cover_url, '<null>') from public.books where id = 1),
          '내가 적은 출판사|<null>', '빈 값은 원래 값 유지');

-- 5. 값 검사: ISBN 13자리 숫자, 표지는 https
reset role;
update public.books set isbn = null where id = 1;
set local role authenticated;
select throws_ok($$select public.fill_book_info(1, '12345', null, null)$$, 'P0001', 'error.badBookInfo', 'ISBN 13자리 아니면 거부');
select throws_ok($$select public.fill_book_info(1, '9788982819278', null, 'http://x.com/a.jpg')$$, 'P0001', 'error.badBookInfo', 'http 표지 거부');

-- 6. 모임에서 뺀 책
select throws_ok($$select public.fill_book_info(3, '9788954682152', null, null)$$, 'P0001', 'error.archived', '모임에서 뺀 책 거부');

-- 7. 주인 아님
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000f2","role":"authenticated"}';
select throws_ok($$select public.fill_book_info(1, '9788982819278', null, null)$$, 'P0001', 'error.notOwner', '주인 아니면 거부');

-- 8. pending 멤버
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000f3","role":"authenticated"}';
select throws_ok($$select public.fill_book_info(1, '9788982819278', null, null)$$, 'P0001', 'error.notActiveMember', 'pending 거부');

select * from finish();
rollback;
