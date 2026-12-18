begin;
select plan(15);

select has_table('public', t, t || ' 테이블이 있음')
  from unnest(array['books','requests','reads','events','book_genres','book_keywords','kdc_classes']) as t;

select hasnt_column('public', 'reads', 'started_at', 'reads에는 started_at이 없음');
select col_is_pk('public', 'kdc_classes', 'code', 'kdc_classes의 기본키는 code');
select is((select count(*) from public.kdc_classes where length(code) = 1), 10::bigint, 'KDC 류 10개');
select is((select count(*) from public.kdc_classes where length(code) = 2), 100::bigint, 'KDC 강 100개');
select is((select name_ko from public.kdc_classes where code = '13'), '철학의 체계', 'KDC 6판 강 13 이름');

-- 가상 멤버 (보리=주인, 모모=다른 사람)
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000b1', 'bori.s@example.com', '{"full_name":"보리"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'momo.s@example.com', '{"full_name":"모모"}');

select throws_ok($$insert into public.books (title, owner_id, holder_id, status, pass_to_id, created_by)
  values ('가상책', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2', 'RETURNING',
          '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b1')$$,
  '23514', null, 'RETURNING인데 pass_to가 주인이 아니면 거부');
select throws_ok($$insert into public.books (title, owner_id, holder_id, status, created_by)
  values ('가상책', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2', 'AT_HOME',
          '00000000-0000-0000-0000-0000000000b1')$$,
  '23514', null, 'AT_HOME인데 보유자가 주인이 아니면 거부');
select throws_ok($$insert into public.books (title, owner_id, holder_id, status, pass_to_id, created_by)
  values ('가상책', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b1', 'READING',
          '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b1')$$,
  '23514', null, 'READING인데 pass_to가 있으면 거부');

select * from finish();
rollback;
