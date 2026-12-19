-- 가상 닉네임만. 트리거(handle_new_user)가 members 행을 만든다.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'bori@example.com',   '{"full_name":"보리"}'),
  ('00000000-0000-0000-0000-000000000002', 'momo@example.com',   '{"full_name":"모모"}'),
  ('00000000-0000-0000-0000-000000000003', 'dubu@example.com',   '{"full_name":"두부"}'),
  ('00000000-0000-0000-0000-000000000004', 'kongi@example.com',  '{"full_name":"콩이"}'),
  ('00000000-0000-0000-0000-000000000005', 'bamtol@example.com', '{"full_name":"밤톨"}')
on conflict (id) do nothing;

update public.members set role = 'admin', status = 'active'
 where id = '00000000-0000-0000-0000-000000000001';

-- 1단계-2: 모모·두부·콩이는 active, 밤톨은 pending 인데 온보딩은 끝낸 상태 (관리 화면 승인 확인용)
update public.members set status = 'active'
 where id in ('00000000-0000-0000-0000-000000000002',
              '00000000-0000-0000-0000-000000000003',
              '00000000-0000-0000-0000-000000000004');
update public.members set onboarded_at = created_at
 where id in ('00000000-0000-0000-0000-000000000001',
              '00000000-0000-0000-0000-000000000002',
              '00000000-0000-0000-0000-000000000003',
              '00000000-0000-0000-0000-000000000004',
              '00000000-0000-0000-0000-000000000005');
