-- 1단계-3c-2: events 트리거(0019)가 만드는 책 알림. 상태는 실제 RPC로만 만든다.
-- 각 RPC 전에 발신함을 비우고, 뒤에 (받는 사람:종류) 목록을 비교한다.
-- postgres로 실행하고 request.jwt.claims로 로그인한 멤버를 바꾼다 (발신함을 읽기 위해).
begin;
select plan(47);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000f1', 'bori.p@example.com',   '{"full_name":"보리P"}'),
  ('00000000-0000-0000-0000-0000000000f2', 'momo.p@example.com',   '{"full_name":"모모P"}'),
  ('00000000-0000-0000-0000-0000000000f3', 'dubu.p@example.com',   '{"full_name":"두부P"}'),
  ('00000000-0000-0000-0000-0000000000f4', 'kong.p@example.com',   '{"full_name":"콩이P"}'),
  ('00000000-0000-0000-0000-0000000000f5', 'bamtol.p@example.com', '{"full_name":"밤톨P"}');
update public.members set status = 'active'
  where id::text between '00000000-0000-0000-0000-0000000000f1' and '00000000-0000-0000-0000-0000000000f4';
update public.members set role = 'admin' where id = '00000000-0000-0000-0000-0000000000f1';
-- 밤톨P는 pending 그대로

-- 모르는 닉네임은 예외 (null로 조용히 넘어가지 않게)
create function pg_temp.uid(p_nick text) returns uuid language plpgsql as $$
begin
  case p_nick
    when '보리P' then return '00000000-0000-0000-0000-0000000000f1';
    when '모모P' then return '00000000-0000-0000-0000-0000000000f2';
    when '두부P' then return '00000000-0000-0000-0000-0000000000f3';
    when '콩이P' then return '00000000-0000-0000-0000-0000000000f4';
    when '밤톨P' then return '00000000-0000-0000-0000-0000000000f5';
    else raise exception 'unknown test nickname: %', p_nick;
  end case;
end $$;

-- 멤버 전환 + 발신함 비우기 (다음 RPC 하나의 알림만 보이게)
create function pg_temp.act(p_nick text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.uid(p_nick), 'role', 'authenticated')::text, true);
  delete from public.push_outbox;
end $$;

-- 본인에게 간 알림 기록 (actor-never-notified 용)
create temp table self_push (recipient uuid);

-- 발신함 전체를 '이름:종류' 정렬 목록으로. 본인에게 간 행은 self_push에 남긴다
create function pg_temp.got() returns text[] language plpgsql as $$
begin
  insert into self_push
    select o.recipient_id from public.push_outbox o
    where o.recipient_id = (current_setting('request.jwt.claims')::json->>'sub')::uuid;
  return coalesce((
    select array_agg(m.display_name || ':' || o.kind::text order by m.display_name, o.kind::text)
    from public.push_outbox o join public.members m on m.id = o.recipient_id), '{}');
end $$;

-- 한 사람에게 간 알림의 params
create function pg_temp.params(p_nick text) returns jsonb language sql as $$
  select params from public.push_outbox where recipient_id = pg_temp.uid(p_nick) $$;

-- 주인 = 본인으로 책 등록
create function pg_temp.reg(p_title text, p_mode public.register_mode) returns bigint language sql as $$
  select public.register_book(null, p_title, null, null, null,
    (current_setting('request.jwt.claims')::json->>'sub')::uuid, p_mode) $$;

-- ===== 책 A: 보리P 주인(빌려주기 먼저). 모모P → 두부P 순서로 돈다 =====
select pg_temp.act('보리P');
select set_config('t.a', pg_temp.reg('가상책A', 'LEND_FIRST')::text, true);

-- (추가) 집에 있는 책 신청 → 주인에게 book_requested
select pg_temp.act('모모P'); select public.request_book(current_setting('t.a')::bigint);
select is(pg_temp.got(), array['보리P:book_requested'], 'request-at-home: 집에 있는 책 신청 → 주인에게');

select pg_temp.act('모모P'); select public.mark_received(array[current_setting('t.a')::bigint]);
select is(pg_temp.got(), array['보리P:book_received'], 'receive-from-owner: 모모P 받음 → 보리P');

-- request-queue: 읽는 중인 책에 신청 → 대기열, 알림 없음
select pg_temp.act('두부P'); select public.request_book(current_setting('t.a')::bigint);
select is(pg_temp.got(), '{}'::text[], 'request-queue: 읽는 중인 책 신청 → 0건');

-- finish-to-next
select pg_temp.act('모모P'); select public.finish_reading(current_setting('t.a')::bigint);
select is(pg_temp.got(), array['두부P:book_coming'], 'finish-to-next: 두부P에게 book_coming');
select is(pg_temp.params('두부P'),
  jsonb_build_object('from', '모모P', 'title', '가상책A', 'book_id', current_setting('t.a')),
  'finish-to-next: params from·title·book_id(문자열)');
select is(jsonb_typeof(pg_temp.params('두부P')->'book_id'), 'string', 'finish-to-next: book_id는 문자열');

-- receive
select pg_temp.act('두부P'); select public.mark_received(array[current_setting('t.a')::bigint]);
select is(pg_temp.got(), array['모모P:book_received'], 'receive: 두부P 받음 → 모모P');
select is(pg_temp.params('모모P'),
  jsonb_build_object('to', '두부P', 'title', '가상책A', 'book_id', current_setting('t.a')),
  'receive: params to·title·book_id');

-- finish-no-next: 대기자 없음 → HOLDING (FINISH + HOLD) 알림 없음
select pg_temp.act('두부P'); select public.finish_reading(current_setting('t.a')::bigint);
select is(pg_temp.got(), '{}'::text[], 'finish-no-next: 대기자 없음 → 0건');
select is((select status::text from public.books where id = current_setting('t.a')::bigint), 'HOLDING',
  'finish-no-next: 보관 상태');

-- ===== 책 B: 모모P 보관 중 → 두부P 받을 차례, 콩이P 대기 =====
select pg_temp.act('보리P');
select set_config('t.b', pg_temp.reg('가상책B', 'LEND_FIRST')::text, true);
select pg_temp.act('모모P'); select public.request_book(current_setting('t.b')::bigint);
select pg_temp.act('모모P'); select public.mark_received(array[current_setting('t.b')::bigint]);
select pg_temp.act('모모P'); select public.finish_reading(current_setting('t.b')::bigint);
select is((select status::text from public.books where id = current_setting('t.b')::bigint), 'HOLDING',
  'B 준비: 모모P 보관 중');

-- request-immediate
select pg_temp.act('두부P'); select public.request_book(current_setting('t.b')::bigint);
select is(pg_temp.got(), array['모모P:book_requested'], 'request-immediate: 보관 중 책 신청 → 보유자 모모P');
select is(pg_temp.params('모모P'),
  jsonb_build_object('to', '두부P', 'title', '가상책B', 'book_id', current_setting('t.b')),
  'request-immediate: params to·title·book_id');

-- 받을 차례가 정해진 뒤의 신청은 대기열 → 0건
select pg_temp.act('콩이P'); select public.request_book(current_setting('t.b')::bigint);
select is(pg_temp.got(), '{}'::text[], 'request-queue-behind-pass-to: 0건');

-- queue-cancel-silent: 대기열 뒤의 콩이P 취소 → 0건
select pg_temp.act('콩이P'); select public.cancel_request(current_setting('t.b')::bigint);
select is(pg_temp.got(), '{}'::text[], 'queue-cancel-silent: 대기열 취소 → 0건');
select pg_temp.act('콩이P'); select public.request_book(current_setting('t.b')::bigint);

-- cancel-pass-to-with-next
select pg_temp.act('두부P'); select public.cancel_request(current_setting('t.b')::bigint);
select is(pg_temp.got(), array['모모P:book_receiver_changed', '콩이P:book_coming'],
  'cancel-pass-to-with-next: 보유자에게 바뀜, 새 받을 사람에게 book_coming');
select is(pg_temp.params('모모P'),
  jsonb_build_object('to', '콩이P', 'title', '가상책B', 'book_id', current_setting('t.b')),
  'cancel-pass-to-with-next: 보유자 params to = 새 받을 사람');
select is(pg_temp.params('콩이P'),
  jsonb_build_object('from', '모모P', 'title', '가상책B', 'book_id', current_setting('t.b')),
  'cancel-pass-to-with-next: 새 받을 사람 params from = 보유자');

-- separate-read-by-pass-to (대기 없음): CANCEL 줄대로 book_request_canceled, SEPARATE_READ는 추가 없음
select pg_temp.act('콩이P'); select public.mark_read_separately(current_setting('t.b')::bigint);
select is(pg_temp.got(), array['모모P:book_request_canceled'],
  'separate-read-by-pass-to (no next): 보유자에게 취소 1건만');
select is(pg_temp.params('모모P'),
  jsonb_build_object('actor', '콩이P', 'title', '가상책B', 'book_id', current_setting('t.b')),
  'separate-read-by-pass-to (no next): params actor');

-- reclaim
select pg_temp.act('보리P'); select public.reclaim_book(current_setting('t.b')::bigint);
select is(pg_temp.got(), array['모모P:book_reclaim'], 'reclaim: 보유자 모모P에게');
select is(pg_temp.params('모모P'),
  jsonb_build_object('owner', '보리P', 'title', '가상책B', 'book_id', current_setting('t.b')),
  'reclaim: params owner·title·book_id');

-- ===== 책 C: 모모P 보관 중 → 두부P 받을 차례, 대기 없음 =====
select pg_temp.act('보리P');
select set_config('t.c', pg_temp.reg('가상책C', 'LEND_FIRST')::text, true);
select pg_temp.act('모모P'); select public.request_book(current_setting('t.c')::bigint);
select pg_temp.act('모모P'); select public.mark_received(array[current_setting('t.c')::bigint]);
select pg_temp.act('모모P'); select public.finish_reading(current_setting('t.c')::bigint);
select pg_temp.act('두부P'); select public.request_book(current_setting('t.c')::bigint);

-- cancel-pass-to-no-next
select pg_temp.act('두부P'); select public.cancel_request(current_setting('t.c')::bigint);
select is(pg_temp.got(), array['모모P:book_request_canceled'], 'cancel-pass-to-no-next: 보유자에게');
select is(pg_temp.params('모모P'),
  jsonb_build_object('actor', '두부P', 'title', '가상책C', 'book_id', current_setting('t.c')),
  'cancel-pass-to-no-next: params actor = 두부P');

-- separate-read-by-pass-to (대기 있음): CANCEL 줄대로 바뀜 + book_coming
select pg_temp.act('두부P'); select public.request_book(current_setting('t.c')::bigint);
select pg_temp.act('콩이P'); select public.request_book(current_setting('t.c')::bigint);
select pg_temp.act('두부P'); select public.mark_read_separately(current_setting('t.c')::bigint);
select is(pg_temp.got(), array['모모P:book_receiver_changed', '콩이P:book_coming'],
  'separate-read-by-pass-to (next): CANCEL 줄대로, SEPARATE_READ는 추가 없음');

-- 받을 차례 아닌 사람의 따로 읽음 → 0건
select pg_temp.act('보리P'); select public.request_book(current_setting('t.c')::bigint);
select pg_temp.act('보리P'); select public.mark_read_separately(current_setting('t.c')::bigint);
select is(pg_temp.got(), '{}'::text[], 'separate-read-queue: 대기열 사람의 따로 읽음 → 0건');

-- ===== 책 D: 주인이 집에 있는 자기 책 읽기 시작 (T8b), 고치기, 빼기 =====
select pg_temp.act('보리P');
select set_config('t.d', pg_temp.reg('가상책D', 'LEND_FIRST')::text, true);
select pg_temp.act('보리P'); select public.request_book(current_setting('t.d')::bigint);
select is(pg_temp.got(), '{}'::text[], 'request-owner-self-start: T8b → 0건');
select is((select status::text from public.books where id = current_setting('t.d')::bigint), 'READING',
  'request-owner-self-start: 주인이 읽는 중');

-- archive-edit-silent (대기자가 있어도 EDIT·ARCHIVE는 알림 없음)
select pg_temp.act('모모P'); select public.request_book(current_setting('t.d')::bigint);
select pg_temp.act('보리P'); select public.update_book_info(current_setting('t.d')::bigint, '가상책D2', null, null, null);
select is(pg_temp.got(), '{}'::text[], 'archive-edit-silent: update_book_info → 0건');
select is((select count(*)::int from public.events where book_id = current_setting('t.d')::bigint and type = 'EDIT'), 1,
  'archive-edit-silent: EDIT 기록은 남음');
select pg_temp.act('보리P'); select public.archive_book(current_setting('t.d')::bigint);
select is(pg_temp.got(), '{}'::text[], 'archive-edit-silent: archive_book → 0건');

-- ===== register =====
select pg_temp.act('보리P');
select set_config('t.e', pg_temp.reg('가상책E', 'READ_NOW')::text, true);
select is(
  (select array_agg(m.display_name order by m.display_name) from public.push_outbox o
     join public.members m on m.id = o.recipient_id
    where o.kind = 'book_registered' and m.display_name like '%P'),
  array['두부P', '모모P', '콩이P'],
  'register: 모모P·두부P·콩이P 각 book_registered');
select is((select count(*)::int from public.push_outbox where recipient_id = pg_temp.uid('보리P')), 0,
  'register: 등록한 보리P에게 없음');
select is((select count(*)::int from public.push_outbox where recipient_id = pg_temp.uid('밤톨P')), 0,
  'register-skips-pending: pending 밤톨P 0건');
select is((select count(*)::int from public.push_outbox),
  (select count(*)::int from public.members where status = 'active' and id <> pg_temp.uid('보리P')),
  'register: 본인 뺀 활성 멤버 전원에게 한 번씩');
select is((select count(*)::int from public.push_outbox where kind <> 'book_registered'), 0,
  'register: 다른 종류 없음');
select is(pg_temp.params('모모P'),
  jsonb_build_object('title', '가상책E', 'book_id', current_setting('t.e')),
  'register: params title·book_id');
select pg_temp.got();  -- self_push 기록

-- 다른 사람을 주인으로 등록 → 주인도 활성 멤버라 받음, 등록한 본인만 빠짐
select pg_temp.act('모모P');
select public.register_book(null, '가상책F', null, null, null, pg_temp.uid('콩이P'), 'LEND_FIRST');
select is((select count(*)::int from public.push_outbox where recipient_id = pg_temp.uid('콩이P')), 1,
  'register-for-other: 주인 콩이P도 받음');
select is((select count(*)::int from public.push_outbox where recipient_id = pg_temp.uid('모모P')), 0,
  'register-for-other: 등록한 모모P는 없음');
select pg_temp.got();  -- self_push 기록

-- ===== push-error-keeps-rpc: 발신함 INSERT가 실패해도 버튼은 성공 =====
select pg_temp.act('보리P');
select set_config('t.g', pg_temp.reg('가상책G', 'READ_NOW')::text, true);
select pg_temp.act('모모P'); select public.request_book(current_setting('t.g')::bigint);
alter table public.push_outbox add constraint t_block check (false) not valid;
select pg_temp.act('보리P');
select lives_ok($$select public.finish_reading(current_setting('t.g')::bigint)$$,
  'push-error-keeps-rpc: finish_reading 성공');
select is((select status::text from public.books where id = current_setting('t.g')::bigint), 'READY_TO_PASS',
  'push-error-keeps-rpc: 책 상태는 바뀜');
select is((select count(*)::int from public.push_outbox), 0, 'push-error-keeps-rpc: 발신함 0건');
alter table public.push_outbox drop constraint t_block;

-- ===== 본인 제외 =====
select is((select count(*)::int from self_push), 0, 'actor-never-notified: 모든 사례에서 본인에게 간 알림 없음');

-- 트리거 함수는 클라이언트가 직접 못 부름
select is(has_function_privilege('authenticated', 'public._events_push()', 'execute'), false,
  'authenticated는 _events_push 실행 불가');
select is(has_function_privilege('anon', 'public._events_push()', 'execute'), false,
  'anon은 _events_push 실행 불가');

-- 배지 수 함수도 클라이언트가 직접 못 부름
select ok(not has_function_privilege('authenticated', 'public.incoming_count(uuid)', 'execute'),
  'authenticated는 incoming_count 실행 불가');
select ok(not has_function_privilege('anon', 'public.incoming_count(uuid)', 'execute'),
  'anon은 incoming_count 실행 불가');

select * from finish();
rollback;
