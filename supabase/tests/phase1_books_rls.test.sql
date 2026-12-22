begin;
-- 시드(supabase/seed.sql)의 시험용 책이 있어도 빈 책 표에서 시작한다 (롤백되는 트랜잭션 안)
truncate public.books restart identity cascade;
select plan(13);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000c1', 'bori.r@example.com', '{"full_name":"보리"}'),
  ('00000000-0000-0000-0000-0000000000c2', 'momo.r@example.com', '{"full_name":"모모"}');
update public.members set status = 'active' where id = '00000000-0000-0000-0000-0000000000c1';  -- 보리 active, 모모 pending

insert into public.books (id, title, owner_id, holder_id, status, created_by) overriding system value
  values (9001, '가상책', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c1', 'AT_HOME',
          '00000000-0000-0000-0000-0000000000c1');
insert into public.requests (book_id, member_id) values (9001, '00000000-0000-0000-0000-0000000000c2');
insert into public.reads (book_id, member_id, via) values (9001, '00000000-0000-0000-0000-0000000000c1', 'CIRCULATION');
insert into public.events (book_id, actor_id, type) values (9001, '00000000-0000-0000-0000-0000000000c1', 'REGISTER');
insert into public.book_genres (book_id, depth, code, name_ko, name_en) values (9001, 1, '8', '문학', 'Literature');
insert into public.book_keywords (book_id, keyword, source) values (9001, '가상', 'member');

-- pending 사용자(모모): 아무것도 못 봄
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c2","role":"authenticated"}';
select is((select count(*) from public.books), 0::bigint, 'pending: books 0행');
select is((select count(*) from public.requests), 0::bigint, 'pending: requests 0행');
select is((select count(*) from public.reads), 0::bigint, 'pending: reads 0행');
select is((select count(*) from public.events), 0::bigint, 'pending: events 0행');
select is((select count(*) from public.kdc_classes where length(code) = 1), 10::bigint, '로그인 사용자는 kdc_classes를 읽음');

-- active 사용자(보리)
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}';
select is((select count(*) from public.books), 1::bigint, 'active: books 1행');
select is((select count(*) from public.book_genres) + (select count(*) from public.book_keywords), 2::bigint, 'active: 장르·키워드 읽음');
select throws_ok($$insert into public.books (title, owner_id, holder_id, status, created_by)
  values ('x', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c1', 'AT_HOME',
          '00000000-0000-0000-0000-0000000000c1')$$, '42501', null, 'active: books INSERT 거부');
select throws_ok($$update public.books set title = 'x'$$, '42501', null, 'active: books UPDATE 거부');
select throws_ok($$delete from public.requests$$, '42501', null, 'active: requests DELETE 거부');
select throws_ok($$insert into public.events (book_id, actor_id, type)
  values (9001, '00000000-0000-0000-0000-0000000000c1', 'REGISTER')$$, '42501', null, 'active: events INSERT 거부');

-- anon
set local role anon;
select throws_ok($$select * from public.kdc_classes$$, '42501', null, 'anon: kdc_classes 거부');
select throws_ok($$select * from public.books$$, '42501', null, 'anon: books 거부');

select * from finish();
rollback;
