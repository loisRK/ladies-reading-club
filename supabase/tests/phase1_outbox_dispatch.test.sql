begin;
select plan(32);

-- 가상 유저만. 관리자(보리D) + 대기(모모D)
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'boriD@example.com', '{"full_name":"보리D"}'),
  ('00000000-0000-0000-0000-0000000000d2', 'momoD@example.com', '{"full_name":"모모D"}');
update public.members set role = 'admin', status = 'active' where id = '00000000-0000-0000-0000-0000000000d1';

-- 시드 값에 기대지 않는다: 이 트랜잭션 안에서 Vault 를 비우고 시작
delete from vault.secrets where name in ('outbox_function_url', 'outbox_secret', 'outbox_auth');
delete from public.push_outbox;

create temp table q0 as select count(*)::int n from net.http_request_queue;
grant all on q0 to authenticated;

-- 1~3. no-secret-still-commits: Vault 가 비어도 승인은 성공, 행은 pending, 요청은 안 나감
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}';
select lives_ok($$select public.approve_member('00000000-0000-0000-0000-0000000000d2')$$,
  'no-secret-still-commits: Vault 없어도 approve_member 성공');
reset role;
select is((select status::text from public.push_outbox
            where recipient_id = '00000000-0000-0000-0000-0000000000d2' and kind = 'member_approved'),
          'pending', 'outbox 행은 pending');
select is((select count(*)::int from net.http_request_queue), (select n from q0),
          'Vault 없으면 http 요청 0건');

-- 4~8. Vault 값을 넣으면 트리거가 요청을 1건 만든다
select vault.create_secret('http://example.invalid/functions/v1/send-push', 'outbox_function_url');
select vault.create_secret('test-outbox-secret', 'outbox_secret');
select vault.create_secret('test-anon-key', 'outbox_auth');

create temp table q1 as select coalesce(max(id), 0) m from net.http_request_queue;
create temp table o1 as
  select public._enqueue_push('00000000-0000-0000-0000-0000000000d2', 'member_approved', '{}') id;

select is((select count(*)::int from net.http_request_queue where id > (select m from q1)),
          1, '_enqueue_push → http 요청 1건');
select is((select (convert_from(body, 'utf8')::jsonb->>'outboxId')::bigint
             from net.http_request_queue where id > (select m from q1)),
          (select id from o1), 'body 에 outboxId');
select is((select headers->>'x-outbox-secret' from net.http_request_queue where id > (select m from q1)),
          'test-outbox-secret', '헤더 x-outbox-secret');
select is((select headers->>'Authorization' from net.http_request_queue where id > (select m from q1)),
          'Bearer test-anon-key', '헤더 Authorization = Bearer <outbox_auth>');
select is((select url from net.http_request_queue where id > (select m from q1)),
          'http://example.invalid/functions/v1/send-push', 'url = outbox_function_url');

-- 9~10. claim_outbox: 첫 호출 1행(attempts 1), 곧바로 두 번째 0행
select is((select attempts from public.claim_outbox((select id from o1))), 1,
          'claim 첫 호출: attempts 1');
select is((select count(*)::int from public.claim_outbox((select id from o1))), 0,
          '30초 안의 두 번째 claim 은 0행');

-- 11. 멈춘 행: claimed_at 을 31초 전으로 돌리면 다시 잡힘
update public.push_outbox set claimed_at = now() - interval '31 seconds' where id = (select id from o1);
select is((select attempts from public.claim_outbox((select id from o1))), 2,
          '31초 지난 멈춘 행은 다시 잡힘 (attempts 2)');

-- 12~14. finish_outbox sent → 기록, 이후 claim 0행
select lives_ok($$select public.finish_outbox((select id from o1), 'sent', null)$$, 'finish_outbox sent');
select ok((select status = 'sent' and sent_at is not null and last_error is null
             from public.push_outbox where id = (select id from o1)),
          'sent: status·sent_at 기록');
update public.push_outbox set claimed_at = null where id = (select id from o1);
select is((select count(*)::int from public.claim_outbox((select id from o1))), 0, 'sent 행은 claim 0행');

-- 15. failed + last_error 기록 (sent_at 은 비움)
create temp table o2 as
  select public._enqueue_push('00000000-0000-0000-0000-0000000000d2', 'member_approved', '{}') id;
select public.finish_outbox((select id from o2), 'failed', 'status 500');
select ok((select status = 'failed' and sent_at is null and last_error = 'status 500'
             from public.push_outbox where id = (select id from o2)),
          'failed: status·last_error 기록');

-- 16~18. 잡히지 않는 행: attempts 3 / skipped / send_after 미래
insert into public.push_outbox (recipient_id, kind, status, attempts)
values ('00000000-0000-0000-0000-0000000000d2', 'member_approved', 'failed', 3);
select is((select count(*)::int from public.claim_outbox((select max(id) from public.push_outbox))), 0,
          'attempts 3 행은 claim 0행');
insert into public.push_outbox (recipient_id, kind, status)
values ('00000000-0000-0000-0000-0000000000d2', 'member_approved', 'skipped');
select is((select count(*)::int from public.claim_outbox((select max(id) from public.push_outbox))), 0,
          'skipped 행은 claim 0행');
insert into public.push_outbox (recipient_id, kind, send_after)
values ('00000000-0000-0000-0000-0000000000d2', 'member_approved', now() + interval '1 hour');
select is((select count(*)::int from public.claim_outbox((select max(id) from public.push_outbox))), 0,
          'send_after 미래 행은 claim 0행');

-- 19~20. retry_outbox: 30초 지난 pending·failed(attempts<3, 잡힌 지 30초 지남)만
-- 지금 행: approve 행(pending), o1(sent), o2(failed,0), failed/3, skipped, 미래 → created_at 을 1분 전으로
update public.push_outbox set created_at = now() - interval '1 minute';
-- 막 잡힌 행(제외 대상) 하나 + 방금 만든 행(30초 안, 제외 대상) 하나
insert into public.push_outbox (recipient_id, kind, created_at, claimed_at, attempts)
values ('00000000-0000-0000-0000-0000000000d2', 'member_approved', now() - interval '1 minute', now(), 1);
select public._enqueue_push('00000000-0000-0000-0000-0000000000d2', 'member_approved', '{}');
create temp table q3 as select coalesce(max(id), 0) m from net.http_request_queue;

select is(public.retry_outbox(), 2, 'retry_outbox: approve 행(pending) + o2(failed) = 2');
select is((select count(*)::int from net.http_request_queue where id > (select m from q3)), 2,
          'retry_outbox 가 건수만큼 요청을 만듦');

-- 20b. 하루 넘은 행: claim 안 됨, retry_outbox 가 skipped/expired 로 표시
insert into public.push_outbox (recipient_id, kind, created_at)
values ('00000000-0000-0000-0000-0000000000d2', 'member_approved', now() - interval '2 days');
create temp table old1 as select max(id) id from public.push_outbox;
select is((select count(*)::int from public.claim_outbox((select id from old1))), 0,
          '하루 넘은 행은 claim 0행');
select public.retry_outbox();
select is((select status::text from public.push_outbox where id = (select id from old1)), 'skipped',
          '하루 넘은 행은 retry_outbox 가 skipped 로');
select is((select last_error from public.push_outbox where id = (select id from old1)), 'expired',
          'last_error = expired');

-- 21. service_role 은 claim/finish 가능
set local role service_role;
select lives_ok($$select * from public.claim_outbox((select max(id) from public.push_outbox))$$,
  'service_role 은 claim_outbox 실행 가능');
reset role;

-- 22~25. 클라이언트 역할 거부
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}';
select throws_ok($$select * from public.claim_outbox(1)$$, '42501', null, 'authenticated 는 claim_outbox 불가');
select throws_ok($$select public.finish_outbox(1, 'sent', null)$$, '42501', null, 'authenticated 는 finish_outbox 불가');
select throws_ok($$select public.retry_outbox()$$, '42501', null, 'authenticated 는 retry_outbox 불가');
select throws_ok($$select public._dispatch_outbox(1)$$, '42501', null, 'authenticated 는 _dispatch_outbox 불가');
reset role;

-- 26. 재시도 크론
select is((select schedule from cron.job where jobname = 'outbox-retry'), '* * * * *',
          'cron.job 에 outbox-retry (1분마다)');

-- 27. 크론 실행 기록 정리 (매일, 7일 지난 기록 삭제)
select is((select schedule from cron.job where jobname = 'cron-history-cleanup'), '15 3 * * *',
          'cron.job 에 cron-history-cleanup (매일 03:15 UTC)');
insert into cron.job_run_details (jobid, runid, command, status, start_time, end_time)
values (999001, 999001, 'old', 'succeeded', now() - interval '8 days', now() - interval '8 days'),
       (999002, 999002, 'recent', 'succeeded', now() - interval '1 day', now() - interval '1 day');
do $$ begin execute (select command from cron.job where jobname = 'cron-history-cleanup'); end $$;
select is((select count(*)::int from cron.job_run_details where runid = 999001), 0,
          '정리 크론: 7일 지난 실행 기록은 지워짐');
select is((select count(*)::int from cron.job_run_details where runid = 999002), 1,
          '정리 크론: 최근 실행 기록은 남음');

select * from finish();
rollback;
