begin;
select plan(18);

-- 가상 유저만 사용
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'bori.t@example.com',  '{"full_name":"보리"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'momo.t@example.com',  '{"name":"모모"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'abcdefghijklmnopqrstuvwxyz@example.com', '{}'),
  ('00000000-0000-0000-0000-0000000000a4', 'kongi.t@example.com', '{"full_name":"  ","locale":"en"}');

-- 1~2. 트리거
select is((select status::text || '/' || display_name || '/' || role::text || '/' || locale
             from public.members where id = '00000000-0000-0000-0000-0000000000a1'),
          'pending/보리/member/ko', '가입하면 pending 멤버 행이 생기고 이름은 보리');
select is((select display_name from public.members where id = '00000000-0000-0000-0000-0000000000a3'),
          'abcdefghijklmnopqrst', '이름이 없으면 이메일 앞부분, 20자로 자름');
select is((select display_name || '/' || locale from public.members where id = '00000000-0000-0000-0000-0000000000a4'),
          'kongi.t/en', '공백 이름은 이메일 앞부분으로, locale en 반영');

-- 모모를 active로 (postgres 권한)
update public.members set status = 'active' where id = '00000000-0000-0000-0000-0000000000a2';

-- 3. 보리(pending)는 자기 행만 봄
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select count(*)::int from public.members), 1, 'pending 보리는 자기 행만 보임');

-- 4. role 변경 거부
select throws_ok($$update public.members set role = 'admin' where id = '00000000-0000-0000-0000-0000000000a1'$$,
  '42501', null, '자기 role을 admin으로 못 바꿈');
select throws_ok($$update public.members set status = 'active' where id = '00000000-0000-0000-0000-0000000000a1'$$,
  '42501', null, '자기 status를 못 바꿈');

-- 5. 남의 행 UPDATE 0행
create temp table upd_count (n int);
grant all on upd_count to authenticated;
do $$
declare n int;
begin
  update public.members set display_name = '해킹' where id = '00000000-0000-0000-0000-0000000000a2';
  get diagnostics n = row_count;
  insert into upd_count values (n);
end $$;
select is((select n from upd_count), 0, '남의 display_name은 0행 변경');

-- 6. 자기 locale 변경
select lives_ok($$update public.members set locale = 'en' where id = '00000000-0000-0000-0000-0000000000a1'$$,
  '자기 locale 변경 성공');

-- 7. endpoint 소유권 이전
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$select public.save_push_subscription('https://e/1','p','a','ua')$$, '모모 구독 저장');
select lives_ok($$select public.save_push_subscription('https://e/m','p','a','ua')$$, '모모 두 번째 구독 저장');
select is((select count(*)::int from public.members), 9, 'active 모모는 전원 보임(시드 5 + 테스트 4)');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$select public.save_push_subscription('https://e/1','p2','a2','ua2')$$, '보리가 같은 endpoint 저장');
select is((select count(*)::int from public.push_subscriptions), 1, '보리에게는 자기 구독 1행만 보임(모모의 e/m은 안 보임)');
create temp table del_count (n int);
grant all on del_count to authenticated;
do $$
declare n int;
begin
  delete from public.push_subscriptions where member_id = '00000000-0000-0000-0000-0000000000a2';
  get diagnostics n = row_count;
  insert into del_count values (n);
end $$;
select is((select n from del_count), 0, '보리가 모모 구독 DELETE는 0행');
select throws_ok($$insert into public.push_subscriptions (member_id, endpoint, p256dh, auth)
  values ('00000000-0000-0000-0000-0000000000a2', 'https://e/x', 'p', 'a')$$,
  '42501', null, '모모 member_id로 직접 INSERT는 RLS 위반');
reset role;
select is((select count(*)::int from public.push_subscriptions), 2, '전체 구독은 2행(보리 e/1, 모모 e/m)');
select is((select member_id::text from public.push_subscriptions where endpoint = 'https://e/1'),
          '00000000-0000-0000-0000-0000000000a1', 'endpoint 하나, 주인은 보리');

-- 9. anon 거부
set local role anon;
select throws_ok($$select public.save_push_subscription('https://e/2','p','a','ua')$$,
  '42501', null, '익명은 구독 저장 불가');
reset role;

select * from finish();
rollback;
