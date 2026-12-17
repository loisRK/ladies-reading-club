create table public.push_subscriptions (
  id         bigint generated always as identity primary key,
  member_id  uuid not null references public.members(id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);

create index push_subscriptions_member_idx on public.push_subscriptions (member_id);

-- 같은 endpoint 행은 주인이 누구든 지우고 본인 행으로 저장 (폰을 다른 계정으로 쓸 때 대비)
create function public.save_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_user_agent text
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  new_id bigint;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
  insert into public.push_subscriptions (member_id, endpoint, p256dh, auth, user_agent)
  values (uid, p_endpoint, p_p256dh, p_auth, p_user_agent)
  returning id into new_id;
  return new_id;
end $$;

revoke execute on function public.save_push_subscription(text, text, text, text) from public, anon;
grant  execute on function public.save_push_subscription(text, text, text, text) to authenticated;
