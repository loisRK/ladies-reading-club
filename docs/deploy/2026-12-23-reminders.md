# 리마인드 알림 — 원격 반영 체크리스트

> Lois가 직접 확인하며 하나씩 진행한다. **각 단계는 Lois 확인 후 실행.** 이 문서 작성 단계에서는 어떤 배포 명령도 원격에 실행하지 않았다.
> 각 단계 맨 아래 "되돌리기" = 문제가 생기면 이렇게 원래대로.
> 운영 DB에는 마이그레이션 0024까지 올라가 있다. 이번엔 **0025(알림 종류 4개)·0026(state_since·기록 표·send_reminders·크론)** 두 개가 새로 올라가고, **기존 `send-push` 함수를 재배포**한다(새 문구 4종). 웹 화면 변경은 없다.
> 설계: `docs/superpowers/specs/2026-12-23-reminders-design.md`. 동작 요약: `docs/db-schema.md` 6장 "리마인드 알림".
> **순서: 함수 → DB → 확인 → merge.**

## 0. 시작 전 확인
- [ ] 로컬에서 전체 검사가 통과한 상태 (`supabase test db`, `cd apps/web && npm test && npm run typecheck && npm run lint`)
- [ ] PR의 CI(Actions)가 초록색이다
- [ ] 각 단계 전에 Lois 확인

## 1. 함수 먼저: send-push 재배포 (Lois 확인 후 실행)
```bash
supabase functions deploy send-push --yes
```
- 이유: 새 문구 4종(`remind_send`·`remind_return`·`remind_reading`·`remind_receive`)이 함수 안에 있다. DB를 먼저 올리면 첫 리마인드(가장 이른 것은 10:00 KST 크론)가 문구 없는 종류로 나갈 수 있다. 함수를 먼저 올리면 안전하다. 기존 종류의 동작은 그대로다.
- 되돌리기: 이전 커밋으로 체크아웃해 같은 명령으로 다시 배포. (DB를 아직 안 올렸으면 리마인드는 하나도 안 나간다.)

## 2. DB 올리기 (마이그레이션 0025·0026) (Lois 확인 후 실행)
파일:
- `supabase/migrations/20261223000006_0025_reminder_kinds.sql` (enum 값 추가만)
- `supabase/migrations/20261223000007_0026_reminders.sql`
```bash
supabase db push --linked --dry-run       # 0025·0026 두 개만 나오는지 확인
supabase db push --linked --yes
```
- [ ] dry-run 결과에 `20261223000006_0025_reminder_kinds`, `20261223000007_0026_reminders` 두 개만 보인다
- 이 마이그레이션이 하는 일: `books.state_since` 칼럼(기존 책은 마지막 상태 기록 시각으로 채움) + 상태·보유자·받을 사람이 바뀌면 다시 세는 트리거, 보낸 기록 표 `book_reminders`, 함수 `send_reminders()`, 크론 `reminders-daily`(매일 01:00 UTC = 10:00 KST). **알림은 이 단계에서 바로 나가지 않는다** — 다음 10:00 KST 크론부터.

## 3. 확인 (SQL Editor, 읽기 전용)
```sql
-- 크론 1행, 주기 '0 1 * * *'
select jobname, schedule, command from cron.job where jobname = 'reminders-daily';

-- 0 이어야 한다
select count(*) from public.books where state_since is null;

-- 당장 대상 미리보기 (보내지 않고 셈). first_due_kst = 1번째가 나갈 수 있는 첫 날(KST).
-- due_now = 다음 10시 크론에 1번째가 나갈 책 (받는 사람 비활성·2번째 여부는 계산에 안 넣은 대략값)
with c as (
  select b.id, b.title, b.status,
         (now() at time zone 'Asia/Seoul')::date - (b.state_since at time zone 'Asia/Seoul')::date as days,
         case when b.status = 'READING' then 21 else 3 end as first_day,
         (select count(*) from public.requests q where q.book_id = b.id and q.member_id <> b.holder_id) as waiting,
         (select count(*) from public.book_reminders r where r.book_id = b.id and r.state_since = b.state_since) as sent
    from public.books b
   where b.status in ('READY_TO_PASS', 'RETURNING', 'READING', 'IN_TRANSIT')
)
select id, title, status, days, waiting, sent,
       (now() at time zone 'Asia/Seoul')::date + greatest(first_day - days, 0) as first_due_kst,
       (days >= first_day and (status <> 'READING' or waiting > 0) and sent = 0) as due_now
  from c
 order by days desc;
```
- [ ] 크론 1행, `state_since is null` 0
- 늦게 배포하는 경우: 12-23에 멈춘 책이 배포 날 이미 7일째를 넘었다면, 첫 실행에 1번째가 나가고 바로 다음 날 2번째가 이어서 나간다(연달아 2통). 미리보기 쿼리를 확인하고 배포 전에 Lois와 상의한다.
- [ ] 미리보기: 설계(5.1) 기준으로 12-23에 상태가 바뀐 책이 가장 이르므로 `first_due_kst`가 2026-12-26 이후. `due_now`가 true인 책이 너무 많으면(첫날 몰림) 크론 전에 Lois와 상의.
- 첫 실행 뒤 (10:00 KST 이후) 확인:
  ```sql
  select r.book_id, r.kind, r.stage, r.sent_at, o.status
    from public.book_reminders r
    left join public.push_outbox o
      on o.recipient_id = r.recipient_id and o.kind = r.kind and o.created_at = r.sent_at
   order by r.sent_at desc limit 20;
  ```

## 되돌리기 (Lois 확인 후 실행)
**리마인드만 끈다.** SQL Editor에서:
```sql
select cron.unschedule('reminders-daily');
```
- 칼럼(`state_since`)·표(`book_reminders`)·함수·enum 값은 남겨도 해롭지 않다(크론이 없으면 아무것도 안 나감). enum 값은 Postgres에서 지울 수 없다.
- 다시 켜기: `select cron.schedule('reminders-daily', '0 1 * * *', 'select public.send_reminders()');`

## 4. 합치기 (**맨 마지막**) (Lois 확인 후 실행)
웹 화면 변경은 없다(타입 파일·테스트 픽스처만). 함수·DB를 올린 뒤 문서·코드 정리용으로 merge.
- [ ] PR을 main에 merge (merge 전에 Lois 확인)
- [ ] Actions가 초록색으로 끝난다
- 되돌리기: 이전 커밋을 main에 되돌리는 PR (force push 금지).

## 5. 확인 메모
- 실기기: 리마인드 알림이 10시쯤 오는지, 누르면 홈(`remind_reading`은 책 상세)으로 가는지. 결과는 `docs/phase0-checklist.md`에 적는다.
