-- RPC ② (0008)에서 시나리오 표가 다루지 않는 것: 여러 권 받기 롤백, payload, 완독일 수정, 모임에서 빼기, 실행 권한
begin;
select plan(40);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000e1', 'bori.x@example.com', '{"full_name":"보리"}'),
  ('00000000-0000-0000-0000-0000000000e2', 'momo.x@example.com', '{"full_name":"모모"}'),
  ('00000000-0000-0000-0000-0000000000e3', 'dubu.x@example.com', '{"full_name":"두부"}'),
  ('00000000-0000-0000-0000-0000000000e4', 'kong.x@example.com', '{"full_name":"콩이"}');
update public.members set status = 'active';

-- 9201: 두부가 받을 차례(내 책) / 9202: 콩이가 받을 차례(남의 책) / 9203: 두부가 받을 차례
-- 9204: 두부가 받을 차례, 대기열 두부·콩이 / 9205: 보리가 자기 책을 읽는 중, 대기열 두부·콩이
-- 9206: 모모가 다 읽고 보관 중 / 9207: 모임에서 뺀 책 (보리 읽음)
insert into public.books (id, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values
  (9201, '가상책1', '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e2', 'READY_TO_PASS',
   '00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000e1'),
  (9202, '가상책2', '00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000e1', 'READY_TO_PASS',
   '00000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000e2'),
  (9203, '가상책3', '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e2', 'READY_TO_PASS',
   '00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000e1'),
  (9204, '가상책4', '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e2', 'READY_TO_PASS',
   '00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000e1'),
  (9205, '가상책5', '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e1', 'READING',
   null, '00000000-0000-0000-0000-0000000000e1'),
  (9206, '가상책6', '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e2', 'HOLDING',
   null, '00000000-0000-0000-0000-0000000000e1'),
  (9207, '가상책7', '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e1', 'ARCHIVED',
   null, '00000000-0000-0000-0000-0000000000e1');
insert into public.requests (book_id, member_id, requested_at) values
  (9201, '00000000-0000-0000-0000-0000000000e3', '2026-11-01 09:00:01+09'),
  (9202, '00000000-0000-0000-0000-0000000000e4', '2026-11-01 09:00:01+09'),
  (9203, '00000000-0000-0000-0000-0000000000e3', '2026-11-01 09:00:01+09'),
  (9204, '00000000-0000-0000-0000-0000000000e3', '2026-11-01 09:00:01+09'),
  (9204, '00000000-0000-0000-0000-0000000000e4', '2026-11-01 09:00:02+09'),
  (9205, '00000000-0000-0000-0000-0000000000e3', '2026-11-01 09:00:01+09'),
  (9205, '00000000-0000-0000-0000-0000000000e4', '2026-11-01 09:00:02+09');
insert into public.reads (book_id, member_id, via) values
  (9201, '00000000-0000-0000-0000-0000000000e1', 'CIRCULATION'),
  (9203, '00000000-0000-0000-0000-0000000000e1', 'CIRCULATION'),
  (9204, '00000000-0000-0000-0000-0000000000e1', 'CIRCULATION'),
  (9206, '00000000-0000-0000-0000-0000000000e1', 'CIRCULATION'),
  (9206, '00000000-0000-0000-0000-0000000000e2', 'CIRCULATION'),
  (9207, '00000000-0000-0000-0000-0000000000e1', 'CIRCULATION');

-- ---------- 두부 ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000e3","role":"authenticated"}';
-- 내 책(9201, 먼저 처리됨) + 남의 책(9202) → 전부 취소
select throws_ok($$select public.mark_received(array[9202, 9201]::bigint[])$$, 'P0001', 'error.notReceiver',
  '여러 권 중 하나라도 내 차례가 아니면 거부');
select throws_ok($$select public.mark_received('{}'::bigint[])$$, 'P0001', 'error.notFound', '빈 목록 → error.notFound');
select throws_ok($$select public.mark_received(array[9201, 999999]::bigint[])$$, 'P0001', 'error.notFound',
  '없는 책이 섞이면 error.notFound');
select public.mark_received(array[9203]::bigint[]);
select public.mark_read_separately(9204, date '2026-11-05');
reset role;

select is((select status::text from public.books where id = 9201), 'READY_TO_PASS', '롤백: 내 책 상태 그대로');
select is((select holder_id from public.books where id = 9201), '00000000-0000-0000-0000-0000000000e2'::uuid,
  '롤백: 내 책 보유자 그대로');
select is((select count(*)::int from public.requests where book_id = 9201), 1, '롤백: 내 대기열 행 그대로');
select is((select count(*)::int from public.events where book_id in (9201, 9202)), 0, '롤백: 이벤트 없음');

select is((select payload->'book'->>'status' from public.events where book_id = 9203 and type = 'RECEIVE'),
  'READY_TO_PASS', 'RECEIVE payload.book = 받기 전 상태');
select is((select payload->'removed_requests'->0->>'member_id' from public.events where book_id = 9203 and type = 'RECEIVE'),
  '00000000-0000-0000-0000-0000000000e3', 'RECEIVE payload에 지운 본인 requests 행');
select is((select array[from_id, to_id] from public.events where book_id = 9203 and type = 'RECEIVE'),
  array['00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000e3']::uuid[],
  'RECEIVE: 이전 보유자 → 받은 사람');

select is((select array_agg(type order by id) from public.events where book_id = 9204), array['CANCEL', 'SEPARATE_READ'],
  'pass_to가 따로 읽음 → CANCEL, SEPARATE_READ 순서');
select is((select array_agg(payload->'book'->>'status' order by id) from public.events where book_id = 9204),
  array['READY_TO_PASS', 'READY_TO_PASS'], '두 이벤트 모두 payload.book = 바뀌기 전 상태');
select is((select payload->'removed_requests'->0->>'member_id' from public.events where book_id = 9204 and type = 'CANCEL'),
  '00000000-0000-0000-0000-0000000000e3', 'CANCEL payload에 지운 본인 requests 행');
select is((select finished_at from public.reads where book_id = 9204 and member_id = '00000000-0000-0000-0000-0000000000e3'),
  timestamptz '2026-11-05 12:00:00+09', '따로 읽음 지난 완독일 → 그날 12:00 Asia/Seoul');
select is((select via::text from public.reads where book_id = 9204 and member_id = '00000000-0000-0000-0000-0000000000e3'),
  'SEPARATE', '따로 읽음 → via SEPARATE');

-- ---------- 보리: 모임에서 빼기 ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}';
select public.archive_book(9205);
select lives_ok($$select public.update_finished_at(9207, date '2026-10-10')$$, '모임에서 뺀 책도 완독일 수정 가능');
select throws_ok($$select public.update_finished_at(9207, null)$$, 'P0001', 'error.badState',
  '완독일 고치기에 날짜 null → error.badState (오늘로 보지 않음)');
reset role;

select is((select status::text from public.books where id = 9205), 'ARCHIVED', '빼기 → ARCHIVED');
select is((select pass_to_id from public.books where id = 9205), null, '빼기 → pass_to 없음');
select is((select count(*)::int from public.requests where book_id = 9205), 0, '빼기 → 대기열 삭제');
select is((select payload->'book'->>'status' from public.events where book_id = 9205 and type = 'ARCHIVE'),
  'READING', 'ARCHIVE payload.book = 바뀌기 전 상태');
select is((select jsonb_array_length(payload->'removed_requests') from public.events where book_id = 9205 and type = 'ARCHIVE'),
  2, 'ARCHIVE payload에 지운 requests 행 2개');
select is((select payload->'book'->>'pass_to_id' from public.events where book_id = 9205 and type = 'ARCHIVE'),
  null, '주인이 갖고 있을 때만 빼므로 빼기 전에도 pass_to 없음');
select throws_ok($$insert into public.books (title, owner_id, holder_id, status, pass_to_id, created_by) values
  ('가상책8', '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e1', 'AT_HOME',
   '00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000e1')$$,
  '23514', null, '제약: AT_HOME이면 pass_to를 가질 수 없음');
select throws_ok($$insert into public.books (title, owner_id, holder_id, status, pass_to_id, created_by) values
  ('가상책8', '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e1', 'READING',
   '00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000e1')$$,
  '23514', null, '제약: READING이면 pass_to를 가질 수 없음');

-- ---------- 모모: 완독일 수정 두 번 ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000e2","role":"authenticated"}';
select public.update_finished_at(9206, date '2026-11-01');
select public.update_finished_at(9206, date '2026-11-01');
reset role;

select is((select count(*)::int from public.reads where book_id = 9206 and member_id = '00000000-0000-0000-0000-0000000000e2'),
  1, '같은 날짜로 두 번 고쳐도 reads 행 1개');
select is((select finished_at from public.reads where book_id = 9206 and member_id = '00000000-0000-0000-0000-0000000000e2'),
  timestamptz '2026-11-01 12:00:00+09', '고친 완독일 → 그날 12:00 Asia/Seoul');
select ok((select finished_at_edited from public.reads where book_id = 9206 and member_id = '00000000-0000-0000-0000-0000000000e2'),
  '고친 행은 finished_at_edited = true');
select ok(not (select finished_at_edited from public.reads where book_id = 9206 and member_id = '00000000-0000-0000-0000-0000000000e1'),
  '다른 사람 행은 그대로');
select is((select count(*)::int from public.events where book_id = 9206 and type = 'EDIT'), 2, '고칠 때마다 EDIT 이벤트');
select is((select payload->'book'->>'status' from public.events where book_id = 9206 and type = 'EDIT' order by id limit 1),
  'HOLDING', 'EDIT payload.book = 책 행');

-- ---------- anon은 RPC 9개 모두 실행 불가 ----------
set local role anon;
select throws_ok($$select public.register_book('9780000000002', '가상책9', null, null, null,
  '00000000-0000-0000-0000-0000000000e1', 'LEND_FIRST')$$, '42501', null, 'anon: register_book 실행 불가');
select throws_ok($$select public.request_book(9206)$$, '42501', null, 'anon: request_book 실행 불가');
select throws_ok($$select public.cancel_request(9206)$$, '42501', null, 'anon: cancel_request 실행 불가');
select throws_ok($$select public.finish_reading(9206, null)$$, '42501', null, 'anon: finish_reading 실행 불가');
select throws_ok($$select public.reclaim_book(9206)$$, '42501', null, 'anon: reclaim_book 실행 불가');
select throws_ok($$select public.mark_received(array[9206]::bigint[])$$, '42501', null, 'anon: mark_received 실행 불가');
select throws_ok($$select public.mark_read_separately(9206, null)$$, '42501', null, 'anon: mark_read_separately 실행 불가');
select throws_ok($$select public.update_finished_at(9206, date '2026-11-01')$$, '42501', null, 'anon: update_finished_at 실행 불가');
select throws_ok($$select public.archive_book(9206)$$, '42501', null, 'anon: archive_book 실행 불가');

select * from finish();
rollback;
