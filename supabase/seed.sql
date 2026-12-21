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

-- 알림 발신함 발송용 Vault 값 — 로컬 전용 더미. 원격엔 Lois가 Vault에 직접 넣는다 (seed는 원격에 적용되지 않음).
-- outbox_auth 는 Supabase CLI 로컬 고정 anon 키 (공개된 데모 키, `supabase status` 값).
select vault.create_secret('http://host.docker.internal:54321/functions/v1/send-push', 'outbox_function_url');
select vault.create_secret('local-outbox-secret', 'outbox_secret');
select vault.create_secret('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0', 'outbox_auth');
