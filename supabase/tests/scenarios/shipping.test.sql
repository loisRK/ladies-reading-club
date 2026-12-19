-- 생성 파일: 직접 고치지 마세요.
-- 원본: apps/web/src/domain/scenarios/shipping-cases.json
-- 다시 만들기: npm run gen:pgtap
begin;

select plan(25);

-- 가상 유저 보리 (가입 트리거가 pending 멤버를 만든다. pending도 저장할 수 있다)
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000b001', 'shipping-b001@example.com', '{"full_name":"보리"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}';

select lives_ok($$select public.save_shipping('보리', '+852 9123 4567', '서울 마포구 ○○로 12', '')$$, 'hk-phone: 저장됨');
select lives_ok($$select public.save_shipping('보리', '(02) 123-4567', '서울 마포구 ○○로 12', '')$$, 'seoul-paren: 저장됨');
select lives_ok($$select public.save_shipping('보리', '+1 416-555-0199', '서울 마포구 ○○로 12', '')$$, 'us-phone: 저장됨');
select throws_ok($$select public.save_shipping('보리', '12-3456', '서울 마포구 ○○로 12', '')$$, 'P0001', 'error.badShipping', 'phone-6digits: phone 거부');
select lives_ok($$select public.save_shipping('보리', '123-4567', '서울 마포구 ○○로 12', '')$$, 'phone-7digits: 저장됨');
select lives_ok($$select public.save_shipping('보리', '+123456789012345', '서울 마포구 ○○로 12', '')$$, 'phone-15digits: 저장됨');
select throws_ok($$select public.save_shipping('보리', '+1234567890123456', '서울 마포구 ○○로 12', '')$$, 'P0001', 'error.badShipping', 'phone-16digits: phone 거부');
select throws_ok($$select public.save_shipping('보리', '010-1234-abcd', '서울 마포구 ○○로 12', '')$$, 'P0001', 'error.badShipping', 'phone-letter: phone 거부');
select throws_ok($$select public.save_shipping('   ', '010-1234-5678', '서울 마포구 ○○로 12', '')$$, 'P0001', 'error.badShipping', 'name-empty-after-trim: recipientName 거부');
select throws_ok($$select public.save_shipping('가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가', '010-1234-5678', '서울 마포구 ○○로 12', '')$$, 'P0001', 'error.badShipping', 'name-31: recipientName 거부');
select lives_ok($$select public.save_shipping('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '010-1234-5678', '서울 마포구 ○○로 12', '')$$, 'name-30: 저장됨');
select lives_ok($$select public.save_shipping('가가가가가가가가가가가가가가가가가가가가가가가가가가가가가가', '010-1234-5678', '서울 마포구 ○○로 12', '')$$, 'korean-chars-count: 저장됨');
select throws_ok($$select public.save_shipping('보리', '010-1234-5678', '  ', '')$$, 'P0001', 'error.badShipping', 'address-empty: address 거부');
select lives_ok($$select public.save_shipping('보리', '010-1234-5678', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '')$$, 'address-200: 저장됨');
select throws_ok($$select public.save_shipping('보리', '010-1234-5678', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '')$$, 'P0001', 'error.badShipping', 'address-201: address 거부');
select lives_ok($$select public.save_shipping('보리', '010-1234-5678', '서울 마포구 ○○로 12', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')$$, 'detail-100: 저장됨');
select throws_ok($$select public.save_shipping('보리', '010-1234-5678', '서울 마포구 ○○로 12', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')$$, 'P0001', 'error.badShipping', 'detail-101: addressDetail 거부');
select lives_ok($$select public.save_shipping('보리', '010-1234-5678', '서울 마포구 ○○로 12', '   ')$$, 'detail-empty: 저장됨');
select lives_ok($$select public.save_shipping('보리', '010-1234-5678', '서울 마포구 ○○로 12', '  aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa  ')$$, 'detail-trimmed-100: 저장됨');
select throws_ok($$select public.save_shipping('　', '010-1234-5678', '서울 마포구 ○○로 12', '')$$, 'P0001', 'error.badShipping', 'name-ideographic-space-only: recipientName 거부');
select throws_ok($$select public.save_shipping('	
', '010-1234-5678', '서울 마포구 ○○로 12', '')$$, 'P0001', 'error.badShipping', 'name-tab-newline-only: recipientName 거부');
select lives_ok($$select public.save_shipping('보리', '010-1234-5678	', '서울 마포구 ○○로 12', '')$$, 'phone-trailing-tab: 저장됨');
select lives_ok($$select public.save_shipping('보리', '010-1234-5678
', '서울 마포구 ○○로 12', '')$$, 'phone-trailing-newline: 저장됨');
select lives_ok($$select public.save_shipping(' 보리 ', '010-1234-5678', '서울 마포구 ○○로 12', '')$$, 'name-nbsp-padded: 저장됨');
select throws_ok($$select public.save_shipping('보리', '010	1234-5678', '서울 마포구 ○○로 12', '')$$, 'P0001', 'error.badShipping', 'phone-inner-tab: phone 거부');

select * from finish();
rollback;
