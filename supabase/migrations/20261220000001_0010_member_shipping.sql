-- 1단계-2: 배송 정보 (스펙 6장). 본인만 읽고, 쓰기는 RPC로만.
-- 다른 사람(책 보유자)이 읽는 길은 1단계-3에서 따로 연다. events·푸시 params에는 배송 정보를 남기지 않는다.
create table public.member_shipping (
  member_id      uuid primary key references public.members(id) on delete cascade,
  recipient_name text not null check (char_length(recipient_name) between 1 and 30),
  phone          text not null check (phone ~ '^[0-9+()\- ]+$'
                                      and char_length(regexp_replace(phone, '[^0-9]', '', 'g')) between 7 and 15),
  address        text not null check (char_length(address) between 1 and 200),
  address_detail text check (address_detail is null or char_length(address_detail) <= 100),
  updated_at     timestamptz not null default now()
);

alter table public.member_shipping enable row level security;

create policy member_shipping_select_self on public.member_shipping
  for select to authenticated using (member_id = auth.uid());

-- 원격은 자동 권한 부여가 꺼져 있다. 필요한 것만 명시적으로 준다 (anon 없음, 쓰기 권한 없음).
revoke all on public.member_shipping from anon, authenticated;
grant select on public.member_shipping to authenticated;
grant select on public.member_shipping to service_role;

-- 앞뒤 공백 제거. 지우는 문자: 스페이스, \t \n \r \v \f, NBSP(U+00A0), 전각 공백(U+3000).
-- TS normalizeShipping(apps/web/src/domain/shipping.ts)과 반드시 같은 집합이어야 한다.
-- btrim(스페이스만)·[[:space:]](DB 로케일에 따라 다름)는 쓰지 않는다.
create function public._trim_ws(p text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(p, '^[ \t\n\r\v\f\u00a0\u3000]+|[ \t\n\r\v\f\u00a0\u3000]+$', '', 'g')
$$;
revoke execute on function public._trim_ws(text) from public, anon, authenticated;

-- 본인 배송 정보 저장(upsert). 앞뒤 공백 제거 → 검증 → 실패 시 error.badShipping.
create function public.save_shipping(
  p_recipient_name text, p_phone text, p_address text, p_address_detail text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_name   text := public._trim_ws(coalesce(p_recipient_name, ''));
  v_phone  text := public._trim_ws(coalesce(p_phone, ''));
  v_addr   text := public._trim_ws(coalesce(p_address, ''));
  v_detail text := nullif(public._trim_ws(coalesce(p_address_detail, '')), '');
  v_digits int;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not authenticated';
  end if;
  v_digits := char_length(regexp_replace(v_phone, '[^0-9]', '', 'g'));
  if char_length(v_name) not between 1 and 30
     or v_phone !~ '^[0-9+()\- ]+$' or v_digits not between 7 and 15
     or char_length(v_addr) not between 1 and 200
     or (v_detail is not null and char_length(v_detail) > 100) then
    raise exception using errcode = 'P0001', message = 'error.badShipping';
  end if;
  insert into public.member_shipping (member_id, recipient_name, phone, address, address_detail, updated_at)
  values (v_uid, v_name, v_phone, v_addr, v_detail, now())
  on conflict (member_id) do update
    set recipient_name = excluded.recipient_name, phone = excluded.phone,
        address = excluded.address, address_detail = excluded.address_detail,
        updated_at = excluded.updated_at;
end $$;

-- 본인 배송 정보 삭제
create function public.clear_shipping() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'not authenticated';
  end if;
  delete from public.member_shipping where member_id = auth.uid();
end $$;

revoke execute on function public.save_shipping(text, text, text, text), public.clear_shipping() from public, anon;
grant  execute on function public.save_shipping(text, text, text, text), public.clear_shipping() to authenticated;
