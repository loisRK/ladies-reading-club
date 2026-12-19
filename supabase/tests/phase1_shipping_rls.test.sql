-- 1단계-2: member_shipping — 본인만 열람, RPC로만 쓰기 (스펙 6.2)
begin;
select plan(18);

-- 가상 유저만 사용: 보리(pending), 모모(active, 일반), 두부(active, 관리자)
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000c1', 'bori.ship@example.com', '{"full_name":"보리"}'),
  ('00000000-0000-0000-0000-0000000000c2', 'momo.ship@example.com', '{"full_name":"모모"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'dubu.ship@example.com', '{"full_name":"두부"}');
update public.members set status = 'active' where id in
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000c3');
update public.members set role = 'admin' where id = '00000000-0000-0000-0000-0000000000c3';

-- 1. pending 보리도 저장 가능, 값은 trim, 빈 상세 주소는 null
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}';
select lives_ok($$select public.save_shipping('  보리  ', ' 010-1234-5678 ', '  서울 마포구 ○○로 12  ', '   ')$$,
  'pending 보리도 배송 정보 저장');
select is((select recipient_name || '|' || phone || '|' || address || '|' || coalesce(address_detail, '<null>')
             from public.member_shipping),
          '보리|010-1234-5678|서울 마포구 ○○로 12|<null>', '저장 전에 trim, 빈 상세 주소는 null');

-- 2. 두 번째 호출은 같은 행을 덮어씀
select lives_ok($$select public.save_shipping('보리', '010-1234-5678', '서울 마포구 ○○로 12', '3층')$$,
  '다시 저장(upsert)');
select is((select count(*)::int || '/' || min(address_detail) from public.member_shipping), '1/3층', '행은 1개, 상세 주소 갱신');

-- 3. 모모는 자기 행이 없고 보리 행도 못 봄
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c2","role":"authenticated"}';
select is((select count(*)::int from public.member_shipping), 0, '남의 행은 0행');
select lives_ok($$select public.save_shipping('모모', '+852 9123 4567', '서울 종로구 ○○길 1', null)$$, '모모 저장(상세 null)');
select is((select count(*)::int from public.member_shipping), 1, '모모는 자기 행 1개만 보임');

-- 4. 클라이언트 직접 쓰기는 거부
select throws_ok($$insert into public.member_shipping (member_id, recipient_name, phone, address)
  values ('00000000-0000-0000-0000-0000000000c2', 'x', '1234567', 'y')$$, '42501', null, '직접 INSERT 거부');
select throws_ok($$update public.member_shipping set address = 'z'$$, '42501', null, '직접 UPDATE 거부');
select throws_ok($$delete from public.member_shipping$$, '42501', null, '직접 DELETE 거부');

-- 5. 관리자도 남의 행은 0행
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}';
select is((select count(*)::int from public.member_shipping), 0, '관리자 두부도 남의 배송 정보는 0행');

-- 6. clear_shipping은 본인 행만 지움
select lives_ok($$select public.clear_shipping()$$, '두부는 행이 없어도 clear 호출 가능');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c2","role":"authenticated"}';
select lives_ok($$select public.clear_shipping()$$, '모모 clear');
select is((select count(*)::int from public.member_shipping), 0, 'clear 후 0행');
reset role;
select is((select count(*)::int from public.member_shipping), 1, '보리 행은 그대로 (전체 1행)');

-- 7. 이벤트 로그에 배송 정보가 남지 않음
select is((select count(*)::int from public.events where payload::text like '%○○로%'), 0, 'events에 주소가 없음');

-- 8. 미인증
set local role anon;
select throws_ok($$select public.save_shipping('보리', '010-1234-5678', '서울', null)$$, '42501', null, 'anon은 save_shipping 거부');
select throws_ok($$select public.clear_shipping()$$, '42501', null, 'anon은 clear_shipping 거부');
reset role;

select * from finish();
rollback;
