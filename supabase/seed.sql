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
