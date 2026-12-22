-- 배송 정보: 보낼 사람(보유자)이 받는 사람의 행을 읽는 규칙 (0017). RPC로 실제 흐름을 돌린다.
begin;
select plan(13);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000e1', 'bori.h@example.com',  '{"full_name":"보리"}'),
  ('00000000-0000-0000-0000-0000000000e2', 'momo.h@example.com',  '{"full_name":"모모"}'),
  ('00000000-0000-0000-0000-0000000000e3', 'dubu.h@example.com',  '{"full_name":"두부"}'),
  ('00000000-0000-0000-0000-0000000000e4', 'kong.h@example.com',  '{"full_name":"콩이"}');
update public.members set status = 'active'
  where id::text between '00000000-0000-0000-0000-0000000000e1' and '00000000-0000-0000-0000-0000000000e4';

create function pg_temp.uid(p_nick text) returns uuid language sql as $$
  select (case p_nick
    when '보리' then '00000000-0000-0000-0000-0000000000e1' when '모모' then '00000000-0000-0000-0000-0000000000e2'
    when '두부' then '00000000-0000-0000-0000-0000000000e3' when '콩이' then '00000000-0000-0000-0000-0000000000e4'
    else '00000000-0000-0000-0000-0000000000e4' end)::uuid $$;
create function pg_temp.act(p_nick text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_nick), 'role', 'authenticated')::text, true) $$;
create function pg_temp.seen(p_nick text) returns bigint language sql as $$
  select count(*) from public.member_shipping where member_id = pg_temp.uid(p_nick) $$;
create function pg_temp.seen_others(p_me text) returns bigint language sql as $$
  select count(*) from public.member_shipping where member_id <> pg_temp.uid(p_me) $$;

set local role authenticated;

-- 가짜 배송 정보 (보리·모모·두부·콩이)
select pg_temp.act('보리'); select public.save_shipping('보리', '010-1111-0001', '가상시 가상구 1', null);
select pg_temp.act('모모'); select public.save_shipping('모모', '010-1111-0002', '가상시 가상구 2', '201호');
select pg_temp.act('두부'); select public.save_shipping('두부', '010-1111-0003', '가상시 가상구 3', null);
select pg_temp.act('콩이'); select public.save_shipping('콩이', '010-1111-0004', '가상시 가상구 4', null);

-- 책 A: 보리 등록(읽는 중), 모모·두부 신청, 보리 다 읽음 → 모모에게 전달 대기
select pg_temp.act('보리');
select set_config('t.a', public.register_book('9790000000171', '가상책A', null, null, null,
  pg_temp.uid('보리'), 'READ_NOW')::text, true);
select is(pg_temp.seen_others('보리'), 0::bigint, 'reading-owner-none');
select pg_temp.act('모모'); select public.request_book(current_setting('t.a')::bigint);
select pg_temp.act('두부'); select public.request_book(current_setting('t.a')::bigint);
select pg_temp.act('보리'); select public.finish_reading(current_setting('t.a')::bigint);

select is(pg_temp.seen('모모'), 1::bigint, 'holder-sees-pass-to');
select pg_temp.act('두부');
select is(pg_temp.seen('모모'), 0::bigint, 'queue-not-sees-pass-to');
select pg_temp.act('보리');
select is(pg_temp.seen('두부'), 0::bigint, 'holder-not-queue');
select pg_temp.act('콩이');
select is(pg_temp.seen('모모'), 0::bigint, 'other-member-not');

-- 모모가 받음 → 보리는 더 이상 보유자가 아님
select pg_temp.act('모모'); select public.mark_received(array[current_setting('t.a')::bigint]);
select is(pg_temp.seen_others('모모'), 0::bigint, 'reading-holder-none');
select pg_temp.act('보리');
select is(pg_temp.seen('모모'), 0::bigint, 'owner-not-holder');
select is(pg_temp.seen_others('보리'), 0::bigint, 'after-receive-gone');

-- 두부가 신청 취소 → 모모가 다 읽으면 대기자 없음 → HOLDING
select pg_temp.act('두부'); select public.cancel_request(current_setting('t.a')::bigint);
select pg_temp.act('모모'); select public.finish_reading(current_setting('t.a')::bigint);
select is(pg_temp.seen_others('모모'), 0::bigint, 'holding-none');

-- 보리 돌려받기 → RETURNING, pass_to = 보리
select pg_temp.act('보리'); select public.reclaim_book(current_setting('t.a')::bigint);
select pg_temp.act('모모');
select is(pg_temp.seen('보리'), 1::bigint, 'returning-sees-owner');

-- 모모를 pending으로 (클라이언트는 members를 못 고치므로 관리자 권한으로)
reset role;
update public.members set status = 'pending' where id = pg_temp.uid('모모');
set local role authenticated;
select is(pg_temp.seen('보리'), 0::bigint, 'pending-holder-none');
reset role;
update public.members set status = 'active' where id = pg_temp.uid('모모');
set local role authenticated;

select pg_temp.act('두부');
select is(pg_temp.seen('두부'), 1::bigint, 'self-still');

-- 모모는 보리 행을 볼 수는 있어도 고칠 수 없다
select pg_temp.act('모모');
select throws_ok($$update public.member_shipping set phone = '010-0000-0000'
  where member_id = '00000000-0000-0000-0000-0000000000e1'$$, '42501', null, 'no-write-others (권한 거부)');

select * from finish();
rollback;
