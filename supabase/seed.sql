-- 가상 닉네임만. 트리거(handle_new_user)가 members 행을 만든다.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'bori@example.com',   '{"full_name":"보리"}'),
  ('00000000-0000-0000-0000-000000000002', 'momo@example.com',   '{"full_name":"모모"}'),
  ('00000000-0000-0000-0000-000000000003', 'dubu@example.com',   '{"full_name":"두부"}'),
  ('00000000-0000-0000-0000-000000000004', 'kongi@example.com',  '{"full_name":"콩이"}'),
  ('00000000-0000-0000-0000-000000000005', 'bamtol@example.com', '{"full_name":"밤톨"}')
on conflict (id) do nothing;

-- 로컬에서 이 계정으로 로그인(일회용 링크)할 수 있게 인증 서버가 요구하는 칸을 채운다.
-- (aud 가 비면 이메일로 사용자를 못 찾고, 토큰 칸이 NULL 이면 읽다가 실패한다.)
update auth.users set
  instance_id = '00000000-0000-0000-0000-000000000000',
  aud = 'authenticated', role = 'authenticated',
  email_confirmed_at = coalesce(email_confirmed_at, now()),
  created_at = coalesce(created_at, now()), updated_at = coalesce(updated_at, now()),
  raw_app_meta_data = '{"provider":"email","providers":["email"]}',
  confirmation_token = '', recovery_token = '', email_change = '',
  email_change_token_new = '', email_change_token_current = '',
  reauthentication_token = '', phone_change = '', phone_change_token = ''
 where email like '%@example.com';

insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
select u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       'email', now(), now()
  from auth.users u
 where u.email like '%@example.com'
on conflict do nothing;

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

-- 1단계-3a: 시험용 책 (모임에서 실제로 돌려 읽는 7권 + 같은 책 1권). RPC로만 만들어 규칙에 맞는 상태를 얻는다.
-- 운영 DB엔 적용되지 않는다 (seed는 로컬 전용). 책 주인·보유자·대기자는 가상 닉네임만.
-- 멤버 전환: pg_temp.act(n) = 보리(1)·모모(2)·두부(3)·콩이(4). 끝나면 원래 역할로 돌아온다.
create function pg_temp.act(n int) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

begin;
do $$
declare
  bori  constant uuid := '00000000-0000-0000-0000-000000000001';
  momo  constant uuid := '00000000-0000-0000-0000-000000000002';
  dubu  constant uuid := '00000000-0000-0000-0000-000000000003';
  kongi constant uuid := '00000000-0000-0000-0000-000000000004';
  b bigint;
begin
  -- 1 궤도: 보리가 읽는 중, 대기 모모·두부
  perform pg_temp.act(1);
  b := public.register_book('9791194413394', '궤도', '서맨사 하비 (송예슬 옮김)', '서해문집', null, bori, 'READ_NOW');
  perform pg_temp.act(2); perform public.request_book(b);
  perform pg_temp.act(3); perform public.request_book(b);

  -- 2 고래: 모모가 다 읽고 두부에게 보낼 차례 (READY_TO_PASS)
  perform pg_temp.act(2);
  b := public.register_book('9788982819278', '고래', '천명관', '문학동네', null, momo, 'READ_NOW');
  perform pg_temp.act(3); perform public.request_book(b);
  perform pg_temp.act(2); perform public.finish_reading(b);

  -- 3 지상에서 우리는 잠시 매혹적이다: 주인 두부 → 콩이가 읽고 보관 → 두부가 돌려받기 (RETURNING)
  perform pg_temp.act(3);
  b := public.register_book('9791168343467', '지상에서 우리는 잠시 매혹적이다', '오션 브엉 (김목인 옮김)', '인플루엔셜', null, dubu, 'ALREADY_READ');
  perform pg_temp.act(4); perform public.request_book(b); perform public.mark_received(array[b]); perform public.finish_reading(b);
  perform pg_temp.act(3); perform public.reclaim_book(b);

  -- 4 주와 연: 주인 콩이 → 모모가 읽고 보관 (HOLDING)
  perform pg_temp.act(4);
  b := public.register_book('9791168343887', '주와 연', '청예', '래빗홀', null, kongi, 'ALREADY_READ');
  perform pg_temp.act(2); perform public.request_book(b); perform public.mark_received(array[b]); perform public.finish_reading(b);

  -- 5 괴물, 용혜: 주인 모모, 읽고 집에 (AT_HOME, ALREADY_READ)
  perform pg_temp.act(2);
  perform public.register_book('9791193024959', '괴물, 용혜', '김진영', '안전가옥', null, momo, 'ALREADY_READ');

  -- 6 한국이 싫어서 #1: 주인 두부, 안 읽고 빌려주기 (AT_HOME, LEND_FIRST) + 보리가 따로 읽음
  perform pg_temp.act(3);
  b := public.register_book('9788937473074', '한국이 싫어서', '장강명', '민음사', null, dubu, 'LEND_FIRST');
  perform pg_temp.act(1); perform public.mark_read_separately(b);
  -- 6 한국이 싫어서 #2: 같은 ISBN 두 번째 권, 주인 콩이가 읽는 중 (READING)
  perform pg_temp.act(4);
  perform public.register_book('9788937473074', '한국이 싫어서', '장강명', '민음사', null, kongi, 'READ_NOW');

  -- 7 0 영 ZERO 零: 주인 모모가 읽는 중 (READ_NOW)
  perform pg_temp.act(2);
  perform public.register_book('9791160262926', '0 영 ZERO 零', '김사과', '작가정신', null, momo, 'READ_NOW');
end $$;
reset role;
commit;
