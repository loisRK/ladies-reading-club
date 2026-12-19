-- 1단계-2: 알림 발신함 발송 (스펙 7.2)
-- 행 INSERT → pg_net 으로 send-push 호출, send-push 가 claim_outbox/finish_outbox 로 처리,
-- pg_cron 이 1분마다 못 나간 행을 다시 부른다.
-- 비밀 값은 마이그레이션에 없다. Vault 이름만 쓴다:
--   outbox_function_url (send-push 주소), outbox_secret (공유 비밀 값), outbox_auth (게이트웨이용 anon 키)
-- 로컬은 seed.sql 의 더미 값, 원격은 Lois 가 Vault 에 직접 넣는다.

create extension if not exists pg_net with schema extensions;  -- 객체는 net 스키마에 생김
create extension if not exists pg_cron;                         -- cron 스키마

-- 내부 전용: 발신함 행 하나를 send-push 로 보낸다 (비동기, 커밋 뒤에 나감).
-- Vault 값이 하나라도 없으면 조용히 끝낸다 (로컬·원격 설정 전에도 RPC 는 성공해야 함).
-- body 에는 id 만. params·배송 정보는 보내지 않는다.
create function public._dispatch_outbox(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url    text;
  v_secret text;
  v_auth   text;
begin
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'outbox_function_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'outbox_secret';
  select decrypted_secret into v_auth   from vault.decrypted_secrets where name = 'outbox_auth';
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' or coalesce(v_auth, '') = '' then
    return;
  end if;
  perform net.http_post(
    url     := v_url,
    body    := jsonb_build_object('outboxId', p_id),
    headers := jsonb_build_object(
                 'Content-Type',    'application/json',
                 'Authorization',   'Bearer ' || v_auth,
                 'x-outbox-secret', v_secret)
  );
end $$;
revoke execute on function public._dispatch_outbox(bigint) from public, anon, authenticated;

-- INSERT 트리거. 발송 준비가 실패해도 원래 트랜잭션(승인 등)은 깨지 않는다 → 경고만.
create function public._push_outbox_dispatch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform public._dispatch_outbox(new.id);
  exception when others then
    raise warning 'push_outbox dispatch failed for id % (%)', new.id, sqlstate;
  end;
  return null;
end $$;
revoke execute on function public._push_outbox_dispatch() from public, anon, authenticated;

create trigger push_outbox_dispatch
  after insert on public.push_outbox
  for each row execute function public._push_outbox_dispatch();

-- send-push(service_role)가 행을 잡는다. 조건부 UPDATE 한 번이라 동시 호출돼도 한 번만 잡힌다.
-- 잡은 지 30초 안이면 다시 안 잡고, 그보다 오래 멈춘 행은 다시 잡는다 (attempts 3회 상한에 함께 셈).
create function public.claim_outbox(p_id bigint) returns setof public.push_outbox
language sql security definer set search_path = '' as $$
  update public.push_outbox
     set attempts = attempts + 1,
         claimed_at = now()
   where id = p_id
     and send_after <= now()
     and status in ('pending', 'failed')
     and attempts < 3
     and created_at > now() - interval '1 day'  -- 하루 넘은 행은 잡지 않음
     and (claimed_at is null or claimed_at < now() - interval '30 seconds')
  returning *;
$$;

-- send-push 가 결과를 적는다. last_error 에는 상태 코드 등만 (개인정보 금지).
create function public.finish_outbox(p_id bigint, p_status public.outbox_status, p_error text default null)
returns void
language sql security definer set search_path = '' as $$
  update public.push_outbox
     set status     = p_status,
         last_error = p_error,
         sent_at    = case when p_status = 'sent' then now() else sent_at end
   where id = p_id;
$$;

revoke execute on function public.claim_outbox(bigint),
  public.finish_outbox(bigint, public.outbox_status, text) from public, anon, authenticated;
grant execute on function public.claim_outbox(bigint),
  public.finish_outbox(bigint, public.outbox_status, text) to service_role;

-- 재시도: 잡기 조건에 맞고 만든 지 30초 넘은 행을 다시 보낸다. 보낸 건수 반환.
create function public.retry_outbox() returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_n  int := 0;
begin
  -- 하루 넘게 못 나간 행은 포기 (오래된 알림이 뒤늦게 터지지 않게)
  update public.push_outbox set status = 'skipped', last_error = 'expired'
   where status in ('pending', 'failed') and created_at < now() - interval '1 day';
  for v_id in
    select id from public.push_outbox
     where send_after <= now()
       and status in ('pending', 'failed')
       and attempts < 3
       and (claimed_at is null or claimed_at < now() - interval '30 seconds')
       and created_at < now() - interval '30 seconds'
     order by id
  loop
    begin
      perform public._dispatch_outbox(v_id);
      v_n := v_n + 1;
    exception when others then
      raise warning 'push_outbox retry failed for id % (%)', v_id, sqlstate;
    end;
  end loop;
  return v_n;
end $$;
revoke execute on function public.retry_outbox() from public, anon, authenticated;

select cron.schedule('outbox-retry', '* * * * *', 'select public.retry_outbox()');
