-- [보냈어요] 알림 (0021 트리거 SEND). 한 권 → book_sent, 같은 사람에게 여러 권 → book_sent_many 하나 (외 N권).
-- postgres로 실행하고 request.jwt.claims로 로그인한 멤버를 바꾼다 (발신함을 읽기 위해).
begin;
select plan(12);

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

-- 보리P 주인 책 둘(A·B), 콩이P 주인 책 C. 모모P가 셋 다 갖고, A·B는 두부P에게, C는 콩이P에게 반납
select pg_temp.act('보리P');
select set_config('t.a', pg_temp.reg('가상책A', 'LEND_FIRST')::text, true);
select set_config('t.b', pg_temp.reg('가상책B', 'LEND_FIRST')::text, true);
select pg_temp.act('콩이P');
select set_config('t.c', pg_temp.reg('가상책C', 'LEND_FIRST')::text, true);

select pg_temp.act('모모P');
select public.request_book(current_setting('t.a')::bigint);
select public.request_book(current_setting('t.b')::bigint);
select public.request_book(current_setting('t.c')::bigint);
select public.mark_received(array[current_setting('t.a')::bigint, current_setting('t.b')::bigint, current_setting('t.c')::bigint]);
select pg_temp.act('두부P');
select public.request_book(current_setting('t.a')::bigint);
select public.request_book(current_setting('t.b')::bigint);
select pg_temp.act('모모P');
select public.finish_reading(current_setting('t.a')::bigint);
select public.finish_reading(current_setting('t.b')::bigint);
select public.finish_reading(current_setting('t.c')::bigint);   -- 대기자 없음 → HOLDING
select pg_temp.act('콩이P'); select public.reclaim_book(current_setting('t.c')::bigint);

-- 한 권
select pg_temp.act('모모P'); select public.mark_sent(array[current_setting('t.c')::bigint], pg_temp.uid('콩이P'));
select is(pg_temp.got(), array['콩이P:book_sent'], 'send-one: 반납 보냄 → 주인에게 book_sent');
select is(pg_temp.params('콩이P'),
  jsonb_build_object('from', '모모P', 'title', '가상책C', 'book_id', current_setting('t.c')),
  'send-one-params: 보낸 사람·제목·책 번호만');
select is((select status::text from public.books where id = current_setting('t.c')::bigint), 'IN_TRANSIT', 'send-one-status');

-- 같은 사람에게 두 권 → 알림 하나로 묶음
select pg_temp.act('모모P');
-- 받는 사람이 화면과 다르면(그사이 바뀜) 전부 되돌림
select pg_temp.act('모모P');
select throws_ok($$ select public.mark_sent(array[$$ || current_setting('t.a') || $$::bigint], '00000000-0000-0000-0000-0000000000f4'::uuid) $$,
  'P0001', 'error.badState', 'send-wrong-receiver: 받는 사람이 다르면 badState');
select is((select status::text from public.books where id = current_setting('t.a')::bigint), 'READY_TO_PASS', 'send-wrong-receiver-unchanged');
select pg_temp.act('모모P');
select public.mark_sent(array[current_setting('t.a')::bigint, current_setting('t.b')::bigint], pg_temp.uid('두부P'));
select is(pg_temp.got(), array['두부P:book_sent_many'], 'send-many: 두 권 → book_sent_many 하나');
select is(pg_temp.params('두부P') ->> 'more', '1', 'send-many-more: 외 1권');
select is(pg_temp.params('두부P') ->> 'title', '가상책A', 'send-many-title: 첫 책 제목');
select is((select count(*) from public.events where type = 'SEND' and book_id in
  (current_setting('t.a')::bigint, current_setting('t.b')::bigint)), 2::bigint, 'send-many-events: 기록은 권마다');

-- 보낸 사람 본인에게는 알림 없음, 받기는 그대로 됨
select is((select count(*) from self_push), 0::bigint, 'send-never-self');
select pg_temp.act('두부P');
select public.mark_received(array[current_setting('t.a')::bigint, current_setting('t.b')::bigint]);
select is((select count(*) from public.books where holder_id = pg_temp.uid('두부P') and status = 'READING'), 2::bigint,
  'send-then-receive: 전달 중인 책도 받기 됨');

-- T12b: 보낸 반납을 주인이 받았는데 신청자가 있으면 다음 사람에게 book_coming
select pg_temp.act('보리P'); select public.request_book(current_setting('t.c')::bigint);
select pg_temp.act('콩이P'); select public.mark_received(array[current_setting('t.c')::bigint]);
select is(pg_temp.got(), array['모모P:book_received', '보리P:book_coming'], 'receive-T12b: 보낸 사람에게 받음, 다음 사람에게 보내 줄 거예요');

select * from finish();
rollback;
