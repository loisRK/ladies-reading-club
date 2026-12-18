-- RPC ① (0007)에서 시나리오 표가 다루지 않는 것: 완독 시각, payload, created_by, 책 없음, 실행 권한
begin;
select plan(19);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'bori.f@example.com', '{"full_name":"보리"}'),
  ('00000000-0000-0000-0000-0000000000d2', 'momo.f@example.com', '{"full_name":"모모"}'),
  ('00000000-0000-0000-0000-0000000000d3', 'dubu.f@example.com', '{"full_name":"두부"}');
update public.members set status = 'active';

-- 책 3권: 9101·9102 모모가 읽는 중, 9103 보리 책을 모모가 받을 차례(대기열 모모·두부)
insert into public.books (id, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (9101, '가상책1', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d2', 'READING', null,
   '00000000-0000-0000-0000-0000000000d1'),
  (9102, '가상책2', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d2', 'READING', null,
   '00000000-0000-0000-0000-0000000000d1'),
  (9103, '가상책3', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d1', 'READY_TO_PASS',
   '00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000d1');
insert into public.requests (book_id, member_id, requested_at) values
  (9103, '00000000-0000-0000-0000-0000000000d2', '2026-11-01 09:00:01+09'),
  (9103, '00000000-0000-0000-0000-0000000000d3', '2026-11-01 09:00:02+09');
insert into public.reads (book_id, member_id, via) values (9103, '00000000-0000-0000-0000-0000000000d1', 'CIRCULATION');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000d2","role":"authenticated"}';
select public.finish_reading(9101, date '2026-11-10');
select public.finish_reading(9102);
select public.cancel_request(9103);
select throws_ok($$select public.request_book(999999)$$, 'P0001', 'error.notFound', '없는 책 → error.notFound');
select throws_ok($$select public._lock_book(9101)$$, '42501', null, '내부 헬퍼는 실행 불가');
select throws_ok($$select public._finished_at(null)$$, '42501', null, '내부 헬퍼(_finished_at)도 실행 불가');
-- 모모가 보리를 주인으로 등록
select set_config('t.book', public.register_book('9780000000001', '가상책4', null, null, null,
  '00000000-0000-0000-0000-0000000000d1', 'LEND_FIRST')::text, true);
-- 등록 입력 검사: 방식 없음 / 제목 없음·빈칸 → error.badState (아무것도 넣지 않음)
select throws_ok($$select public.register_book(null, '가상책6', null, null, null,
  '00000000-0000-0000-0000-0000000000d1', null)$$, 'P0001', 'error.badState', '등록 방식 null → error.badState');
select throws_ok($$select public.register_book(null, null, null, null, null,
  '00000000-0000-0000-0000-0000000000d1', 'READ_NOW')$$, 'P0001', 'error.badState', '제목 null → error.badState');
select throws_ok($$select public.register_book(null, '   ', null, null, null,
  '00000000-0000-0000-0000-0000000000d1', 'READ_NOW')$$, 'P0001', 'error.badState', '제목 빈칸 → error.badState');
reset role;
select is((select count(*)::int from public.books where title in ('가상책6', '   ') or title is null), 0,
  '거부된 등록은 책을 만들지 않음');

select is((select finished_at from public.reads where book_id = 9101), timestamptz '2026-11-10 12:00:00+09',
  '지난 완독일 → 그날 12:00 Asia/Seoul');
select is((select finished_at from public.reads where book_id = 9102), now(), '완독일 없음 → now()');
select is((select payload->'book'->>'status' from public.events where book_id = 9101 and type = 'FINISH'), 'READING',
  'payload.book = 바뀌기 전 책 행');
select is((select payload->'removed_requests' from public.events where book_id = 9101 and type = 'FINISH'), '[]'::jsonb,
  '지운 대기열 없으면 removed_requests = []');
select is((select jsonb_array_length(payload->'removed_requests') from public.events where book_id = 9103 and type = 'CANCEL'),
  1, '취소 payload에 지운 requests 행 1개');
select is((select payload->'removed_requests'->0->>'member_id' from public.events where book_id = 9103 and type = 'CANCEL'),
  '00000000-0000-0000-0000-0000000000d2', '지운 행은 취소한 본인');
select is((select payload->'book'->>'pass_to_id' from public.events where book_id = 9103 and type = 'CANCEL'),
  '00000000-0000-0000-0000-0000000000d2', '취소 payload.book은 취소 전 pass_to');
select is((select created_by from public.books where id = current_setting('t.book')::bigint),
  '00000000-0000-0000-0000-0000000000d2'::uuid, '등록자는 created_by');
select is((select payload from public.events where book_id = current_setting('t.book')::bigint),
  '{"book": null, "removed_requests": [], "mode": "LEND_FIRST"}'::jsonb, 'REGISTER payload: 이전 행 없음 + 등록 방식');
select is((select actor_id from public.events where book_id = current_setting('t.book')::bigint),
  '00000000-0000-0000-0000-0000000000d2'::uuid, '이벤트 actor = 로그인한 본인');

-- 오늘 날짜(Asia/Seoul)는 now()로 저장
insert into public.books (id, title, owner_id, holder_id, status, created_by) overriding system value values
  (9104, '가상책5', '00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000d3', 'READING',
   '00000000-0000-0000-0000-0000000000d3');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000d3","role":"authenticated"}';
select public.finish_reading(9104, (now() at time zone 'Asia/Seoul')::date);
reset role;
select is((select finished_at from public.reads where book_id = 9104), now(), '오늘 완독일 → now()');

-- anon은 RPC 실행 불가
set local role anon;
select throws_ok($$select public.request_book(9101)$$, '42501', null, 'anon: request_book 실행 불가');

select * from finish();
rollback;
