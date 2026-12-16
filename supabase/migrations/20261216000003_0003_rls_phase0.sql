alter table public.members            enable row level security;
alter table public.push_subscriptions enable row level security;

-- members: 본인 또는 active 멤버끼리 조회, 본인 지정 컬럼만 수정
create policy members_select on public.members
  for select to authenticated
  using (id = auth.uid() or public.is_active_member());

create policy members_update_self on public.members
  for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

revoke all on public.members from anon, authenticated;
grant  select on public.members to authenticated;
grant  update (display_name, locale, installed_at, push_tested_at) on public.members to authenticated;

-- push_subscriptions: 본인 행만. 저장은 save_push_subscription RPC가 기본 경로
create policy push_select_own on public.push_subscriptions
  for select to authenticated using (member_id = auth.uid());
create policy push_insert_own on public.push_subscriptions
  for insert to authenticated with check (member_id = auth.uid());
create policy push_delete_own on public.push_subscriptions
  for delete to authenticated using (member_id = auth.uid());

revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, delete on public.push_subscriptions to authenticated;
