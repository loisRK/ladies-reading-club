-- 현황 뷰 member_book_status와 read_started_at: RPC로 실제 흐름을 돌린 뒤 확인
begin;
select plan(40);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000f1', 'bori.v@example.com',  '{"full_name":"보리"}'),
  ('00000000-0000-0000-0000-0000000000f2', 'momo.v@example.com',  '{"full_name":"모모"}'),
  ('00000000-0000-0000-0000-0000000000f3', 'dubu.v@example.com',  '{"full_name":"두부"}'),
  ('00000000-0000-0000-0000-0000000000f4', 'kong.v@example.com',  '{"full_name":"콩이"}'),
  ('00000000-0000-0000-0000-0000000000f5', 'bamtol.v@example.com','{"full_name":"밤톨"}');
update public.members set status = 'active' where id::text between '00000000-0000-0000-0000-0000000000f1' and '00000000-0000-0000-0000-0000000000f4';

-- 닉네임 → 사용자 전환 / 관계 조회 도우미
create function pg_temp.act(p_nick text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (case p_nick
    when '보리' then '00000000-0000-0000-0000-0000000000f1' when '모모' then '00000000-0000-0000-0000-0000000000f2'
    when '두부' then '00000000-0000-0000-0000-0000000000f3' when '콩이' then '00000000-0000-0000-0000-0000000000f4'
    else '00000000-0000-0000-0000-0000000000f5' end), 'role', 'authenticated')::text, true) $$;
create function pg_temp.uid(p_nick text) returns uuid language sql as $$
  select (case p_nick
    when '보리' then '00000000-0000-0000-0000-0000000000f1' when '모모' then '00000000-0000-0000-0000-0000000000f2'
    when '두부' then '00000000-0000-0000-0000-0000000000f3' when '콩이' then '00000000-0000-0000-0000-0000000000f4'
    else '00000000-0000-0000-0000-0000000000f5' end)::uuid $$;
create function pg_temp.rel(p_book text, p_nick text) returns text language sql as $$
  select s.relation || coalesce(':' || s.queue_position, '') || case when s.is_read then '/read' else '' end
  from public.member_book_status s
  where s.book_id = current_setting(p_book)::bigint and s.member_id = pg_temp.uid(p_nick) $$;
create function pg_temp.bid(p_book text) returns bigint language sql as $$ select current_setting(p_book)::bigint $$;

set local role authenticated;

-- ===== 책 A: 보리가 읽는 중으로 등록 =====
select pg_temp.act('보리');
select set_config('t.a', public.register_book('9790000000065', '가상책A', null, null, null,
  '00000000-0000-0000-0000-0000000000f1', 'READ_NOW')::text, true);
select is(pg_temp.rel('t.a', '보리'), 'READING', 'A: 보리 READING');
select is(pg_temp.rel('t.a', '모모'), 'NONE', 'A: 모모 NONE');
select is((select s.is_owner from public.member_book_status s where s.book_id = pg_temp.bid('t.a')
           and s.member_id = '00000000-0000-0000-0000-0000000000f1'), true, 'A: 보리 is_owner');
select is((select e.created_at from public.events e where e.book_id = pg_temp.bid('t.a') and e.type = 'REGISTER'),
  public.read_started_at(pg_temp.bid('t.a'), '00000000-0000-0000-0000-0000000000f1'),
  'READ_NOW 등록 시각이 주인의 읽기 시작일');

select pg_temp.act('모모'); select public.request_book(pg_temp.bid('t.a'));
select pg_temp.act('두부'); select public.request_book(pg_temp.bid('t.a'));
select is(pg_temp.rel('t.a', '모모'), 'WAITING:1', 'A: 모모 WAITING 1');
select is(pg_temp.rel('t.a', '두부'), 'WAITING:2', 'A: 두부 WAITING 2');
select is(pg_temp.rel('t.a', '콩이'), 'NONE', 'A: 콩이 NONE');

-- 보리 다 읽음 → 모모에게 전달 대기
select pg_temp.act('보리'); select public.finish_reading(pg_temp.bid('t.a'));
select is(pg_temp.rel('t.a', '보리'), 'TO_SEND/read', 'A: 보리 TO_SEND, 읽음 표시 같이');
select is(pg_temp.rel('t.a', '모모'), 'TO_RECEIVE', 'A: 모모 TO_RECEIVE');
select is(pg_temp.rel('t.a', '두부'), 'WAITING:1', 'A: pass_to를 뺀 순번 → 두부 1번');

-- 모모 받음
select pg_temp.act('모모'); select public.mark_received(array[pg_temp.bid('t.a')]);
select is(pg_temp.rel('t.a', '모모'), 'READING', 'A: 모모 READING');
select is(pg_temp.rel('t.a', '보리'), 'READ/read', 'A: 보리 READ');
select is((select e.created_at from public.events e where e.book_id = pg_temp.bid('t.a')
           and e.type = 'RECEIVE' and e.to_id = '00000000-0000-0000-0000-0000000000f2'),
  public.read_started_at(pg_temp.bid('t.a'), '00000000-0000-0000-0000-0000000000f2'),
  'read_started_at = 모모의 RECEIVE 시각');
select is(public.read_started_at(pg_temp.bid('t.a'), '00000000-0000-0000-0000-0000000000f4'), null,
  '아직 안 받은 사람은 null');

-- 모모 → 두부 → 대기자 없음 → 두부가 보관
select public.finish_reading(pg_temp.bid('t.a'));
select pg_temp.act('두부'); select public.mark_received(array[pg_temp.bid('t.a')]);
select public.finish_reading(pg_temp.bid('t.a'));
select is(pg_temp.rel('t.a', '두부'), 'HOLDING/read', 'A: 두부 HOLDING (대기자 없음, 보관)');
select is(pg_temp.rel('t.a', '모모'), 'READ/read', 'A: 모모 READ');

-- 보리가 돌려받기 → 두부는 보낼 차례, 보리는 받을 차례
select pg_temp.act('보리'); select public.reclaim_book(pg_temp.bid('t.a'));
select is(pg_temp.rel('t.a', '두부'), 'TO_SEND/read', 'A: 반납 중 두부 TO_SEND');
select is(pg_temp.rel('t.a', '보리'), 'TO_RECEIVE/read', 'A: 보리 TO_RECEIVE (읽었어도 받을 차례가 우선)');
select public.mark_received(array[pg_temp.bid('t.a')]);
select is(pg_temp.rel('t.a', '보리'), 'SHELVED/read', 'A: 돌아온 책 보리 SHELVED');

-- ===== 책 B: 콩이가 안 읽은 채 등록(첫 대출) =====
select pg_temp.act('콩이');
select set_config('t.b', public.register_book('9790000000066', '가상책B', null, null, null,
  '00000000-0000-0000-0000-0000000000f4', 'LEND_FIRST')::text, true);
select is(pg_temp.rel('t.b', '콩이'), 'SHELVED', 'B: 콩이 SHELVED (안 읽음)');
select is(public.read_started_at(pg_temp.bid('t.b'), '00000000-0000-0000-0000-0000000000f4'), null,
  'B: LEND_FIRST 등록은 읽기 시작이 아님');
-- T8b: 주인이 직접 읽기 시작
select public.request_book(pg_temp.bid('t.b'));
select is(pg_temp.rel('t.b', '콩이'), 'READING', 'B: T8b → 콩이 READING');
select is((select e.created_at from public.events e where e.book_id = pg_temp.bid('t.b') and e.type = 'REQUEST'),
  public.read_started_at(pg_temp.bid('t.b'), '00000000-0000-0000-0000-0000000000f4'),
  'B: T8b REQUEST 시각이 읽기 시작일');
select is(public.read_started_at(pg_temp.bid('t.b'), '00000000-0000-0000-0000-0000000000f2'), null,
  'B: 다른 사람은 null');

-- ===== 책 C: 보리 책(이미 읽음), 두부가 따로 읽음 =====
select pg_temp.act('보리');
select set_config('t.c', public.register_book('9790000000067', '가상책C', null, null, null,
  '00000000-0000-0000-0000-0000000000f1', 'ALREADY_READ')::text, true);
select is(pg_temp.rel('t.c', '보리'), 'SHELVED/read', 'C: 보리 SHELVED, 읽음');
select pg_temp.act('두부'); select public.mark_read_separately(pg_temp.bid('t.c'));
select is(pg_temp.rel('t.c', '두부'), 'READ_SEPARATELY/read', 'C: 두부 READ_SEPARATELY');
select is(public.read_started_at(pg_temp.bid('t.c'), '00000000-0000-0000-0000-0000000000f3'), null,
  'C: 따로 읽은 사람은 null');
select isnt((select finished_at from public.member_book_status
             where book_id = pg_temp.bid('t.c') and member_id = '00000000-0000-0000-0000-0000000000f3'), null,
  'C: finished_at이 뷰에 나옴');

-- ===== 책 D: 신청 후 전달 중(READY_TO_PASS)에 신청한 대기자 =====
select pg_temp.act('보리');
select set_config('t.d', public.register_book('9790000000068', '가상책D', null, null, null,
  '00000000-0000-0000-0000-0000000000f1', 'ALREADY_READ')::text, true);
select pg_temp.act('모모'); select public.request_book(pg_temp.bid('t.d'));
select is(pg_temp.rel('t.d', '모모'), 'TO_RECEIVE', 'D: 집에 있는 책을 신청하면 바로 TO_RECEIVE');
select is(pg_temp.rel('t.d', '보리'), 'TO_SEND/read', 'D: 보리 TO_SEND (주인이 읽음)');
select pg_temp.act('두부'); select public.request_book(pg_temp.bid('t.d'));
select is(pg_temp.rel('t.d', '두부'), 'WAITING:1', 'D: 두부 WAITING 1');

select is(public.read_started_at(pg_temp.bid('t.d'), '00000000-0000-0000-0000-0000000000f2'), null,
  'D: 일반 신청(T8, 모모)은 읽기 시작이 아님');
select is(public.read_started_at(pg_temp.bid('t.d'), '00000000-0000-0000-0000-0000000000f3'), null,
  'D: 대기열 신청(T10, 두부)은 읽기 시작이 아님');

-- ===== 책 F: 보리가 모모를 주인으로 대신 등록 (READ_NOW) =====
select pg_temp.act('보리');
select set_config('t.f', public.register_book('9790000000070', '가상책F', null, null, null,
  '00000000-0000-0000-0000-0000000000f2', 'READ_NOW')::text, true);
select is((select e.created_at from public.events e where e.book_id = pg_temp.bid('t.f') and e.type = 'REGISTER'),
  public.read_started_at(pg_temp.bid('t.f'), '00000000-0000-0000-0000-0000000000f2'),
  'F: 대신 등록해도 주인(모모)의 읽기 시작일 = READ_NOW 등록 시각');

-- ===== 모임에서 뺀 책, pending, 권한 =====
select pg_temp.act('보리');
select set_config('t.e', public.register_book('9790000000069', '가상책E', null, null, null,
  '00000000-0000-0000-0000-0000000000f1', 'ALREADY_READ')::text, true);
select public.archive_book(pg_temp.bid('t.e'));
select is((select count(*)::int from public.member_book_status where book_id = pg_temp.bid('t.e')), 0,
  'ARCHIVED 책은 뷰에 없음');
select is((select count(*)::int from public.member_book_status
           where member_id = '00000000-0000-0000-0000-0000000000f5'), 0, 'pending 멤버는 뷰에 행이 없음');

select pg_temp.act('밤톨');
select is((select count(*)::int from public.member_book_status), 0, 'pending이 보면 0행 (RLS)');
select is(public.read_started_at(pg_temp.bid('t.a'), '00000000-0000-0000-0000-0000000000f2'), null,
  'pending이 부르면 events가 안 보여 null');

reset role;
set local role anon;
select throws_ok($$select * from public.member_book_status$$, '42501', null, 'anon은 뷰 조회 불가');
select throws_ok($$select public.read_started_at(1, '00000000-0000-0000-0000-0000000000f1')$$, '42501', null,
  'anon은 read_started_at 실행 불가');
reset role;

select * from finish();
rollback;
