begin;
select plan(24);

-- 가상 유저만. 관리자 1명(보리T) + 대기 2명(모모T, 두부T) + active 1명(콩이T)
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000b1', 'boriT@example.com',  '{"full_name":"보리T"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'momoT@example.com',  '{"full_name":"모모T"}'),
  ('00000000-0000-0000-0000-0000000000b3', 'dubuT@example.com',  '{"full_name":"두부T"}'),
  ('00000000-0000-0000-0000-0000000000b4', 'kongiT@example.com', '{"full_name":"콩이T"}');
update public.members set role = 'admin', status = 'active' where id = '00000000-0000-0000-0000-0000000000b1';
update public.members set status = 'active' where id = '00000000-0000-0000-0000-0000000000b4';
insert into public.push_subscriptions (member_id, endpoint, p256dh, auth)
values ('00000000-0000-0000-0000-0000000000b2', 'https://push.example/b2', 'k', 'a');

-- 1. 마이그레이션 backfill: 시드의 active 멤버는 onboarded_at 이 있음
select is((select count(*)::int from public.members where status = 'active'
             and onboarded_at is null and id::text like '00000000-0000-0000-0000-00000000000_'),
          0, '시드 active 멤버는 onboarded_at 이 채워져 있음');

create temp table admin_n as
  select count(*)::int n from public.members where role = 'admin' and status = 'active';
grant all on admin_n to authenticated;

-- 2~4. pending 모모T 첫 호출
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select lives_ok($$select public.finish_onboarding()$$, 'pending 첫 호출 성공');
reset role;
select isnt((select onboarded_at from public.members where id = '00000000-0000-0000-0000-0000000000b2'),
            null, 'onboarded_at 채워짐');
select is((select count(*)::int from public.push_outbox where kind = 'member_waiting'
             and params->>'name' = '모모T'),
          (select n from admin_n), '관리자 수만큼 member_waiting 행 (이름 일치)');

-- 5. 두 번째 호출 → 증가 0
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select public.finish_onboarding();
reset role;
select is((select count(*)::int from public.push_outbox where kind = 'member_waiting'),
          (select n from admin_n), '두 번째 호출은 행을 늘리지 않음');

-- 6. active 첫 호출 → 알림 0
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b4","role":"authenticated"}';
select public.finish_onboarding();
reset role;
select is((select count(*)::int from public.push_outbox where params->>'name' = '콩이T'),
          0, 'active가 첫 호출하면 알림 없음');
select isnt((select onboarded_at from public.members where id = '00000000-0000-0000-0000-0000000000b4'),
            null, 'active도 onboarded_at 은 채워짐');

-- 7. 비관리자 approve_member
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select throws_ok($$select public.approve_member('00000000-0000-0000-0000-0000000000b3')$$,
  'P0001', 'error.notAdmin', '비관리자는 승인 못 함');

-- 8. 비관리자 overview
select throws_ok($$select * from public.admin_member_overview()$$,
  'P0001', 'error.notAdmin', '비관리자는 overview 못 봄');

-- 8b. overview 결과 열에 배송 정보 없음
select is(pg_get_function_result('public.admin_member_overview()'::regprocedure) !~ '(recipient|phone|address)', true,
  'overview 결과 열에 배송 열 이름(recipient/phone/address) 없음');

-- 9~10. 클라이언트 직접 접근 거부
select throws_ok($$select * from public.push_outbox$$, '42501', null, 'authenticated는 push_outbox select 불가');
select throws_ok($$insert into public.push_outbox (recipient_id, kind) values ('00000000-0000-0000-0000-0000000000b2','member_approved')$$,
  '42501', null, 'authenticated는 push_outbox insert 불가');
select throws_ok($$select public._enqueue_push('00000000-0000-0000-0000-0000000000b2','member_approved','{}')$$,
  '42501', null, '_enqueue_push 직접 호출 불가');
select throws_ok($$update public.members set onboarded_at = null where id = '00000000-0000-0000-0000-0000000000b2'$$,
  '42501', null, '클라이언트는 onboarded_at 수정 불가');
reset role;

-- 11. 관리자 approve: 없는 uuid / active 대상 / 성공
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$select public.approve_member('00000000-0000-0000-0000-00000000ffff')$$,
  'P0001', 'error.notFound', '없는 멤버 → notFound');
select throws_ok($$select public.approve_member('00000000-0000-0000-0000-0000000000b4')$$,
  'P0001', 'error.badState', 'active 대상 → badState');

-- 12. overview (관리자)
select is((select count(*)::int from public.admin_member_overview()),
          (select count(*)::int from public.members), '관리자는 전체 멤버를 봄');
select is((select has_push from public.admin_member_overview() where id = '00000000-0000-0000-0000-0000000000b2'),
          true, '구독 있는 멤버 has_push = true');
select is((select has_push from public.admin_member_overview() where id = '00000000-0000-0000-0000-0000000000b3'),
          false, '구독 없는 멤버 has_push = false');

-- 13. 성공 승인
select lives_ok($$select public.approve_member('00000000-0000-0000-0000-0000000000b2')$$, '승인 성공');
reset role;
select is((select status::text from public.members where id = '00000000-0000-0000-0000-0000000000b2'),
          'active', 'status 가 active');
select is((select count(*)::int from public.events where type = 'MEMBER_APPROVED' and book_id is null
             and actor_id = '00000000-0000-0000-0000-0000000000b1'
             and to_id = '00000000-0000-0000-0000-0000000000b2'),
          1, 'MEMBER_APPROVED 이벤트 1개');
select is((select count(*)::int from public.push_outbox where kind = 'member_approved'
             and recipient_id = '00000000-0000-0000-0000-0000000000b2' and params = '{}'::jsonb),
          1, 'member_approved 행 1개');

-- 14. approve-then-finish: 두부T 승인 후 finish → member_waiting 0행
update public.members set status = 'active' where id = '00000000-0000-0000-0000-0000000000b3';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b3","role":"authenticated"}';
select public.finish_onboarding();
reset role;
select is((select count(*)::int from public.push_outbox where params->>'name' = '두부T'),
          0, '승인 뒤 finish_onboarding 은 member_waiting 을 만들지 않음');

select * from finish();
rollback;
