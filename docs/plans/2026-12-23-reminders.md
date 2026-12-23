# 리마인드 알림 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 책이 보낼 차례·오래 읽는 중·배송 확인 없음 상태로 멈춰 있으면, 매일 10:00 KST에 한 사람에게 최대 2번 리마인드 알림을 보낸다.

**Architecture:** `books.state_since`(상태·보유자·받을 사람이 바뀔 때마다 갱신)로 경과일을 세고, pg_cron이 매일 `send_reminders()`를 실행해 대상 책을 골라 기존 `_enqueue_push`로 발신함에 넣는다. 보낸 단계는 `book_reminders` 표에 기록해 중복을 막는다. 문구·이동 주소는 `send-push` 공용 코드에 추가한다.

**Tech Stack:** Postgres(pg_cron) + pgTAP, Deno(`send-push` 공용 `_shared`) + `deno test`.

**Spec:** `docs/superpowers/specs/2026-12-23-reminders-design.md`

## Global Constraints
- 브랜치 `feat/reminders`. main 직접 push 금지. 운영 반영·함수 배포는 Lois 확인 후(이 계획에서는 실행하지 않음).
- 알림 3종 × 최대 2번, 한 사람에게만: R1 보낼 차례(READY_TO_PASS·RETURNING) → 보유자 3일·7일 / R2 READING + 보유자 아닌 신청 ≥1 → 보유자 21일·28일 / R3 IN_TRANSIT → pass_to 3일·7일.
- 한 번 실행에 책 하나당 최대 1개. 2번째는 1번째를 보낸 **다음 실행 이후**에만.
- 받는 사람이 `active` 멤버가 아니거나 책이 ARCHIVED면 안 보냄.
- 크론 `'reminders-daily'`, `'0 1 * * *'`(UTC = 10:00 KST).
- kind 이름: `remind_send`, `remind_return`, `remind_reading`, `remind_receive`. params: `{ to, title, book_id }`(R1·R3), `{ title, n, book_id }`(R2). `book_id`는 문자열.
- 문구(ko/en)는 설계 5.4 표 그대로(조사 규칙 `{to:이}`, `{title:을}`는 기존 push-i18n 문법).
- 이동 주소: `remind_reading` → `/books/{book_id}`, 나머지 3개 → `/`.
- 시드·테스트에는 가상 닉네임(보리·모모·두부·콩이·밤톨)만. 시크릿 출력 금지.

## Review Focus
1. **같은 날 크론이 두 번 돌거나 수동 실행** → 두 번째 실행은 0건 — Task 2 테스트.
2. **받는 사람만 바뀐 READY_TO_PASS** → `state_since`가 새로 시작, 옛 기록과 무관하게 3일째에 다시 1번째 — Task 2 테스트.
3. **[보냈어요] 직후(IN_TRANSIT)** → R1은 더 안 나가고 R3 시계가 0부터 — Task 2 테스트.
4. **제목만 고친 책(update_book_info)** → `state_since` 안 바뀜 — Task 2 테스트.
5. **R2에서 신청이 사라진 뒤 28일째** → 2번째 안 보냄 — Task 2 테스트.

---

### Task 1: 알림 종류·문구·이동 주소 (Deno 공용 코드)

**Files:**
- Modify: `supabase/functions/_shared/outbox.ts` (`BookPushKind`에 4개, `outboxUrl`)
- Modify: `supabase/functions/_shared/push-i18n.ts` (`TEXTS`에 4개 ko/en)
- Test: `supabase/functions/_shared/outbox.test.ts`, `supabase/functions/_shared/push-i18n.test.ts`

**Interfaces:**
- Produces: `BookPushKind`에 `'remind_send' | 'remind_return' | 'remind_reading' | 'remind_receive'`. `outboxUrl('remind_reading', { book_id: '7' })` → `'/books/7'`(숫자 아니면 `'/'`), 나머지 셋 → `'/'`.

- [ ] **Step 1: 테스트 작성**
  - `push-i18n.test.ts`: 
    - `pushText('remind_send','ko',{to:'모모',title:'고래'}).body` → `"📦 모모가 『고래』를 기다리고 있어요. 보내면 '보냈어요'를 눌러 주세요"`
    - `pushText('remind_return','ko',{to:'밤톨',title:'궤도'}).body` → `"🏠 『궤도』 주인 밤톨에게 돌려주세요. 보내면 '보냈어요'를 눌러 주세요"`
    - `pushText('remind_reading','ko',{title:'고래',n:'2'}).body` → `'📖 『고래』 잘 읽고 있어요? 기다리는 친구가 2명 있어요'`
    - `pushText('remind_receive','ko',{title:'궤도'}).body` → `"🚚 『궤도』 받았으면 '받았어요'를 눌러 주세요"`
    - en 4개: `"📦 모모 is waiting for \"고래\". Tap 'Sent it' once you've sent it"`, `"🏠 Please return \"궤도\" to 밤톨. Tap 'Sent it' once you've sent it"`, `"📖 How's \"고래\" going? 2 friend(s) are waiting"`, `"🚚 Got \"궤도\"? Tap 'Got it'"`
    - 기존 테스트 방식대로 title은 '교환독서'(en은 기존 en title).
  - `outbox.test.ts`: 위 이동 주소 4가지 + `remind_reading`에 book_id 없음 → `'/'`.
- [ ] **Step 2: 실패 확인** — 루트에서 `npm run test:functions` → 새 테스트 FAIL.
- [ ] **Step 3: 구현** — 타입·TEXTS·outboxUrl. `send-push/index.ts`가 kind 목록을 따로 검사하면 거기도 추가(`deno check supabase/functions/send-push/index.ts`로 확인).
- [ ] **Step 4: 통과 확인** — `npm run test:functions` 전부 PASS, `deno check supabase/functions/send-push/index.ts` OK.
- [ ] **Step 5: 커밋** `feat(functions): 리마인드 알림 문구 4종`.

### Task 2: DB — `state_since`·`book_reminders`·`send_reminders()`·크론 (0025, 0026)

**Files:**
- Create: `supabase/migrations/20261223000006_0025_reminder_kinds.sql` (enum 값 추가만)
- Create: `supabase/migrations/20261223000007_0026_reminders.sql`
- Create: `supabase/tests/phase2_reminders.test.sql`
- Modify: `docs/db-schema.md` (칼럼·표·함수·크론), `apps/web/src/lib/database.types.ts`(`supabase gen types typescript --local`, 웹 테스트 픽스처가 깨지면 `state_since` 추가)
- Create: `docs/deploy/2026-12-23-reminders.md`

**Interfaces:**
- Consumes: Task 1의 kind 이름 4개; 기존 `public._enqueue_push(p_recipient uuid, p_kind public.push_kind, p_params jsonb) returns bigint`.
- Produces:
  - 0025: `alter type public.push_kind add value if not exists` × 4 (0020 형식).
  - `books.state_since timestamptz not null default now()`; 기존 행은 그 책의 마지막 events(`type not in ('EDIT','ARCHIVE')`) `created_at`, 없으면 `books.created_at`.
  - `before update` 트리거 `books_state_since` → `status`·`holder_id`·`pass_to_id` 중 하나라도 `is distinct from`이면 `new.state_since := now()`.
  - 표 `public.book_reminders(book_id bigint references books on delete cascade, kind public.push_kind, stage smallint check (stage in (1,2)), state_since timestamptz, recipient_id uuid references members, sent_at timestamptz not null default now(), primary key (book_id, kind, stage, state_since))`. RLS on, 정책 없음, anon/authenticated 권한 없음.
  - `public.send_reminders() returns int` (security definer, `search_path = ''`, service_role·크론만, authenticated·anon 실행 불가) — 넣은 알림 수 반환. 규칙은 Global Constraints. R1은 RETURNING이면 kind `remind_return`, 아니면 `remind_send`; `to` = pass_to 이름. R2 `n` = 보유자 아닌 신청 수(문자열). 2번째 조건: 같은 `(book_id, kind, state_since)`의 stage 1 기록이 있고 그 `sent_at`이 이번 실행 시작보다 이전.
  - 크론 `select cron.schedule('reminders-daily', '0 1 * * *', 'select public.send_reminders()')`.

- [ ] **Step 1: pgTAP 작성** (`phase2_reminders.test.sql`, 시드 대신 자체 멤버·책, 기존 `phase1_book_enrich.test.sql`처럼 truncate 후 구성, 발신함은 `push_outbox` 행으로 확인). 시간은 `update books set state_since = now() - interval 'N days'`로 흉내(트리거가 덮지 않게 state_since만 바꾸는 update는 트리거 조건에 안 걸림). 단언:
  - `state_since`: 제목만 update → 그대로 / pass_to 변경 → now() 근처 / status 변경 → now() 근처
  - R1 READY_TO_PASS 2일 → 0건 / 3일 → `remind_send` 1건(받는 사람 보유자, params to=받을 사람 이름, book_id) / 바로 재실행 → 0건 / 7일 → stage 2 1건 / 다시 → 0건 / 10일 → 0건
  - R1 3일 전 RETURNING → `remind_return`
  - 받는 사람 바꾼 뒤 state_since 3일 전으로 → 새 1번째 1건
  - R1이 보낸 뒤 IN_TRANSIT로 바뀌고 3일 → `remind_receive`가 pass_to에게, `remind_send` 추가 없음
  - R2 READING 21일 + 신청 0 → 0건 / 신청 2 → `remind_reading` n='2' / 28일 + 신청 모두 삭제 → 0건 / 28일 + 신청 있음 → stage 2
  - 늦은 1번째: READY_TO_PASS 8일, 기록 없음 → 그 실행에선 stage 1만 1건, 같은 실행 안 stage 2 없음; 다음 실행(sent_at을 하루 전으로 바꾸고) → stage 2
  - pass_to가 비활성 멤버 → 0건 / ARCHIVED → 0건
  - 반환값 = 넣은 수
  - `set local role authenticated` → `send_reminders()` 42501
  - cron.job `reminders-daily` 스케줄 `0 1 * * *`
- [ ] **Step 2: 실패 확인** — `supabase db reset && supabase test db` → 새 파일 FAIL.
- [ ] **Step 3: 마이그레이션 0025·0026 작성.** (0025는 enum만 — 같은 트랜잭션에서 새 enum 값을 쓸 수 없음.)
- [ ] **Step 4: 통과 확인** — `supabase db reset && supabase test db` → `Result: PASS`(전체). `supabase gen types typescript --local > apps/web/src/lib/database.types.ts`; `cd apps/web && npm test && npm run typecheck && npm run lint` 통과.
- [ ] **Step 5: 문서** — `docs/db-schema.md` 갱신, `docs/deploy/2026-12-23-reminders.md`(Lois 확인 후 실행 표시): ① `supabase functions deploy send-push --yes` ② `supabase db push --linked --dry-run` → 0025·0026 → `--yes` ③ 확인 쿼리: 크론 존재, `select count(*) from public.books where state_since is null`(0), 당장 대상 미리보기 쿼리(보내지 않고 셈) ④ merge. 되돌리기: `select cron.unschedule('reminders-daily')`(칼럼·표·함수는 남겨도 무해).
- [ ] **Step 6: 커밋** `feat(db): 리마인드 알림 — state_since·send_reminders·매일 10시 크론 (0025·0026)`.
