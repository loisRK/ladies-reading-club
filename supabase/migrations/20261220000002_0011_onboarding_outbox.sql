-- 1단계-2: 온보딩 완료·멤버 승인 RPC + 알림 발신함 표 (스펙 7.1, 8장)
-- 발송 트리거·pg_net·pg_cron 은 다음 마이그레이션(Task 3)에서.

-- 온보딩 끝낸 시각. 클라이언트 UPDATE 권한 없음 (RPC로만).
alter table public.members add column onboarded_at timestamptz;
update public.members set onboarded_at = created_at where status = 'active';

-- 알림 발신함. 문구는 저장하지 않고 보낼 때 받는 사람 locale 로 만든다.
create type public.push_kind     as enum ('member_waiting', 'member_approved');
create type public.outbox_status as enum ('pending', 'sent', 'failed', 'skipped');

create table public.push_outbox (
  id           bigint generated always as identity primary key,
  recipient_id uuid not null references public.members(id) on delete cascade,
  kind         public.push_kind not null,
  params       jsonb not null default '{}',  -- 문구에 넣을 값만. 배송 정보 등 개인정보 금지
  send_after   timestamptz not null default now(),
  status       public.outbox_status not null default 'pending',
  attempts     int not null default 0,
  last_error   text,
  created_at   timestamptz not null default now(),
  sent_at      timestamptz,
  claimed_at   timestamptz                   -- 동시 호출 중복 방지 (잡은 지 30초 안이면 다시 안 잡음)
);
create index push_outbox_status_send_after_idx on public.push_outbox (status, send_after);

alter table public.push_outbox enable row level security;
revoke all on public.push_outbox from anon, authenticated;
grant select, update on public.push_outbox to service_role;

-- 내부 전용: RPC 안에서만 부른다.
create function public._enqueue_push(p_recipient uuid, p_kind public.push_kind, p_params jsonb)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  insert into public.push_outbox (recipient_id, kind, params)
  values (p_recipient, p_kind, coalesce(p_params, '{}'::jsonb))
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public._enqueue_push(uuid, public.push_kind, jsonb) from public, anon, authenticated;

-- 본인 온보딩 완료. 처음 한 번만, 본인이 pending이면 관리자들에게 알림.
create function public.finish_onboarding() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_me  public.members;
  v_admin uuid;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not authenticated';
  end if;
  select * into v_me from public.members where id = v_uid for update;
  if not found or v_me.status not in ('pending', 'active') then
    raise exception using errcode = 'P0001', message = 'error.notActiveMember';
  end if;
  if v_me.onboarded_at is not null then
    return;  -- 멱등
  end if;
  update public.members set onboarded_at = now() where id = v_uid;
  if v_me.status = 'pending' then
    for v_admin in
      select id from public.members where role = 'admin' and status = 'active' order by created_at
    loop
      perform public._enqueue_push(v_admin, 'member_waiting',
                                   jsonb_build_object('name', v_me.display_name));
    end loop;
  end if;
end $$;

-- 관리자가 pending 멤버를 승인.
create function public.approve_member(p_member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_target public.members;
begin
  if not public.is_admin() then
    raise exception using errcode = 'P0001', message = 'error.notAdmin';
  end if;
  select * into v_target from public.members where id = p_member_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'error.notFound';
  end if;
  if v_target.status <> 'pending' then
    raise exception using errcode = 'P0001', message = 'error.badState';
  end if;
  update public.members set status = 'active' where id = p_member_id;
  insert into public.events (book_id, actor_id, type, to_id)
  values (null, auth.uid(), 'MEMBER_APPROVED', p_member_id);
  perform public._enqueue_push(p_member_id, 'member_approved', '{}'::jsonb);
end $$;

-- 관리 화면용 멤버 현황. 배송 정보는 포함하지 않는다.
create function public.admin_member_overview()
returns table (id uuid, display_name text, status public.member_status, created_at timestamptz,
               onboarded_at timestamptz, installed_at timestamptz, has_push boolean,
               push_tested_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception using errcode = 'P0001', message = 'error.notAdmin';
  end if;
  return query
    select m.id, m.display_name, m.status, m.created_at, m.onboarded_at, m.installed_at,
           exists (select 1 from public.push_subscriptions s where s.member_id = m.id),
           m.push_tested_at
      from public.members m
     order by m.created_at, m.id;
end $$;

revoke execute on function public.finish_onboarding(), public.approve_member(uuid),
  public.admin_member_overview() from public, anon;
grant execute on function public.finish_onboarding(), public.approve_member(uuid),
  public.admin_member_overview() to authenticated, service_role;

-- Realtime: members (RLS가 그대로 적용됨)
alter publication supabase_realtime add table public.members;
