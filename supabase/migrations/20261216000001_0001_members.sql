-- 0단계: members + 가입 트리거 + 권한 헬퍼 (docs/db-schema.md 3장)
create type public.member_role   as enum ('member','admin');
create type public.member_status as enum ('pending','active','removed');

create table public.members (
  id             uuid primary key references auth.users(id) on delete cascade,
  display_name   text not null check (char_length(display_name) between 1 and 20),
  role           public.member_role   not null default 'member',
  status         public.member_status not null default 'pending',
  locale         text not null default 'ko' check (locale in ('ko','en')),
  installed_at   timestamptz,
  push_tested_at timestamptz,
  created_at     timestamptz not null default now()
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta  jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  fname text;
begin
  fname := left(btrim(coalesce(
    nullif(btrim(meta->>'full_name'), ''),
    nullif(btrim(meta->>'name'), ''),
    split_part(coalesce(new.email, ''), '@', 1)
  )), 20);
  if fname is null or fname = '' then
    fname := left(replace(new.id::text, '-', ''), 8);  -- 이메일도 없을 때의 최후 대비
  end if;
  insert into public.members (id, display_name, locale)
  values (new.id, fname,
          case when meta->>'locale' in ('ko','en') then meta->>'locale' else 'ko' end);
  return new;
end $$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.is_active_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where id = auth.uid() and status = 'active');
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members
                 where id = auth.uid() and status = 'active' and role = 'admin');
$$;

revoke execute on function public.is_active_member(), public.is_admin() from public, anon;
grant  execute on function public.is_active_member(), public.is_admin() to authenticated;
