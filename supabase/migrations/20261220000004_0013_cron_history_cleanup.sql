-- 0013: pg_cron 실행 기록 정리
-- outbox-retry 가 1분마다 돌며 cron.job_run_details 에 하루 1,440줄을 남긴다.
-- 무료 요금제 DB 용량(500MB)을 갉아먹지 않도록 매일 7일 지난 기록을 지운다.
select cron.schedule(
  'cron-history-cleanup',
  '15 3 * * *',  -- 매일 03:15 UTC (= 12:15 KST)
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$
);
