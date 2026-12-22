-- 1단계-3a: update_book_info — 주인만, 값 trim, EDIT 이벤트, 멱등 (설계 5.7)
begin;
-- 시드(supabase/seed.sql)의 시험용 책이 있어도 빈 책 표에서 시작한다 (롤백되는 트랜잭션 안)
truncate public.books restart identity cascade;
select plan(17);

-- 가상 유저: 보리(active 주인), 모모(active), 두부(pending)
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'bori.info@example.com', '{"full_name":"보리"}'),
  ('00000000-0000-0000-0000-0000000000d2', 'momo.info@example.com', '{"full_name":"모모"}'),
  ('00000000-0000-0000-0000-0000000000d3', 'dubu.info@example.com', '{"full_name":"두부"}');
update public.members set status = 'active' where id in
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d2');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}';
select public.register_book('9788982819278', '고래', '천명관', '문학동네', null,
  '00000000-0000-0000-0000-0000000000d1', 'ALREADY_READ');
select public.register_book('9791194413394', '궤도', '서맨사 하비', '서해문집', null,
  '00000000-0000-0000-0000-0000000000d1', 'ALREADY_READ');

-- 1. 주인 성공: trim, 빈 칸은 null, isbn·kdc는 그대로
select lives_ok($$select public.update_book_info((select id from public.books where isbn = '9788982819278'),
  '  고래 (개정판) ', '', ' 문학동네 ', ' https://example.com/c.jpg ')$$, '주인이 고침');
select is((select title || '|' || coalesce(author, '<null>') || '|' || publisher || '|' || cover_url
             from public.books where isbn = '9788982819278'),
          '고래 (개정판)|<null>|문학동네|https://example.com/c.jpg', '값이 trim되어 반영, 빈 저자는 null');
select is((select isbn || '|' || coalesce(kdc_code, '<null>') from public.books where title = '고래 (개정판)'),
          '9788982819278|<null>', 'isbn·kdc는 안 바뀜');

-- 2. EDIT 이벤트 1개, payload에 book(이전 행)과 changes
select is((select count(*)::int from public.events where type = 'EDIT'
           and book_id = (select id from public.books where isbn = '9788982819278')), 1, 'EDIT 이벤트 1개');
select is((select payload -> 'book' ->> 'title' from public.events where type = 'EDIT'), '고래', 'payload.book은 바뀌기 전 행');
select is((select (payload -> 'changes' -> 'title' ->> 'before') || '>' || (payload -> 'changes' -> 'title' ->> 'after')
             from public.events where type = 'EDIT'), '고래>고래 (개정판)', 'changes.title before/after');
select is((select (payload -> 'changes') ? 'publisher' from public.events where type = 'EDIT'), false, '안 바뀐 칸은 changes에 없음');

-- 3. 같은 값으로 다시 호출하면 이벤트 안 늘어남
select lives_ok($$select public.update_book_info((select id from public.books where isbn = '9788982819278'),
  '고래 (개정판)', null, '문학동네', 'https://example.com/c.jpg')$$, '같은 값으로 다시');
select is((select count(*)::int from public.events where type = 'EDIT'), 1, '이벤트 증가 0');

-- 4. 주인 아님
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000d2","role":"authenticated"}';
select throws_ok($$select public.update_book_info((select id from public.books where isbn = '9788982819278'),
  'x', null, null, null)$$, 'P0001', 'error.notOwner', '주인 아니면 거부');

-- 5. ARCHIVED
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}';
select public.archive_book((select id from public.books where isbn = '9791194413394'));
select throws_ok($$select public.update_book_info((select id from public.books where isbn = '9791194413394'),
  'x', null, null, null)$$, 'P0001', 'error.archived', '모임에서 뺀 책은 거부');

-- 6. 없는 id
select throws_ok($$select public.update_book_info(999999999, 'x', null, null, null)$$,
  'P0001', 'error.notFound', '없는 책');

-- 7. pending 멤버
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000d3","role":"authenticated"}';
select throws_ok($$select public.update_book_info((select id from public.books where isbn = '9788982819278'),
  'x', null, null, null)$$, 'P0001', 'error.notActiveMember', 'pending 멤버 거부');

-- 8. 직접 UPDATE는 여전히 거부
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}';
select throws_ok($$update public.books set title = 'z'$$, '42501', null, '직접 UPDATE 거부');

-- 9. 잘못된 값은 error.badBookInfo, 변경 없음
select throws_ok($$select public.update_book_info((select id from public.books where isbn = '9788982819278'),
  '   ', null, null, null)$$, 'P0001', 'error.badBookInfo', '빈 제목 거부');
select is((select title from public.books where isbn = '9788982819278'), '고래 (개정판)', '거부되면 제목 그대로');

-- 10. anon 실행 거부
set local role anon;
select throws_ok($$select public.update_book_info(1, 'x', null, null, null)$$, '42501', null, 'anon은 실행 못 함');

select * from finish();
rollback;
