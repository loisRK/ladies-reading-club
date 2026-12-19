# 1단계-2 로그인 승인·온보딩 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 친구가 링크 하나로 앱 설치 → 로그인 → 이름·알림·배송 정보 → 승인 대기 → (Lois 승인) → 홈까지 혼자 가고, 알림 2종이 발신함(outbox)을 거쳐 빠짐없이 나간다.

**Architecture:** DB는 `member_shipping`(본인만)과 `push_outbox`(클라이언트 접근 없음)를 더하고, 상태 변경 RPC가 같은 트랜잭션에서 발신함에 적재한다. `AFTER INSERT` 트리거가 `pg_net`으로 `send-push`를 부르고 `pg_cron`이 재시도한다. 앱은 순수 함수 `decideEntry`가 갈 화면을 정하고, React Router + TanStack Query + Realtime(`members`)으로 화면을 그린다.

**Tech Stack:** Supabase Postgres 17 + pgTAP + pg_net + pg_cron + Vault, Deno Edge Function(`send-push`), React 19 + Vite + TS strict + Tailwind, `react-router`(v7, 라이브러리 모드), `@tanstack/react-query` v5, vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-20-phase1-onboarding-design.md` (Lois 승인 2026-12-20). 기존 표·RLS는 `docs/db-schema.md` 3·6·7장.

## Global Constraints
- RPC는 `security definer`, `set search_path = ''`, 이름은 모두 `public.`으로. 실패는 `raise exception using errcode = 'P0001', message = '<i18n 키>'`. 새 키 `error.notAdmin`, `error.badShipping`은 `apps/web/src/domain/types.ts`의 `FAIL_KEYS`와 ko/en 사전에 함께 추가.
- 원격은 자동 권한 부여가 꺼져 있다 → `authenticated`·`service_role` 권한을 마이그레이션에서 명시, `anon`에는 아무것도 주지 않음.
- 마이그레이션 파일명: `202612200000NN_00NN_<이름>.sql` (0010부터).
- 시크릿(발신함 비밀 값, service_role 키, VAPID 개인키)은 저장소·마이그레이션·번들에 넣지 않는다. 로컬용 더미 값만 `supabase/seed.sql`(원격에 적용 안 됨)과 gitignore된 `supabase/functions/.env`에. `.env.example`에는 키 이름만.
- 화면 문구는 전부 `src/i18n/{ko,en}.ts` 키, 둘 다 채움. "웹앱, PWA, 브라우저, 캐시, 권한, 서버, 에러 코드" 금지 (0단계 `/check` 화면만 예외).
- 색·간격은 `tokens.css` 변수(Tailwind 테마)만, 임의 hex 금지. 375px 기준, 터치 영역 `min-h-11` 이상. 기존 `components/ui.tsx`의 `Button`·`Section`·`Note`·`inputClass` 재사용.
- TypeScript `any` 금지. DB 타입은 `supabase gen types typescript --local > apps/web/src/lib/database.types.ts`로 재생성.
- 시드·테스트엔 가상 닉네임만 (보리·모모·두부·콩이·밤톨). 시드의 관리자는 보리.
- 배송 정보는 `push_outbox.params`, `events`, 로그(`console.*`)에 절대 남기지 않는다.
- 비목표: [거절], 관리자 지정, 배송 정보 타인 열람(3번), 책 알림(3번), 5초 지연, 주소 검색, 탈퇴.
- 원격 DB·함수 배포, 확장 켜기, Vault·환경변수 등록은 **이 계획에서 하지 않는다** (Task 10에서 Lois에게 확인받을 체크리스트만 작성).

## Review Focus
1. **승인과 온보딩이 엇갈림** — 관리자가 `onboarded_at` 없는 pending을 승인하면 그 친구는 다음 진입 때 온보딩 없이 앱으로 가고, 그 뒤 `finish_onboarding()`이 불려도 `member_waiting`이 안 나가야 함. (Task 2 pgTAP `approve-then-finish`, Task 5 `decideEntry` 케이스 `active-without-onboarded`)
2. **발신함 중복 호출** — 트리거와 크론이 같은 행을 거의 동시에 부를 때 알림이 두 번 가면 안 됨. (Task 3 pgTAP `claim_outbox` 두 번째 호출 0행)
3. **비밀 값이 없는 환경** — Vault에 값이 없으면(원격 첫 배포 직후, CI) 트리거가 예외 없이 넘어가서 승인 자체는 성공해야 함. (Task 3 pgTAP `no-secret-still-commits`)
4. **전화번호 경계값** — `+852 9123 4567`, `(02) 123-4567`은 통과, 숫자 6개·16개, 문자 포함은 거부. 앱 검증과 DB check가 같은 결과. (Task 1 공유 케이스 표)
5. **온보딩 중간에 앱을 닫았다 열기** — 이름은 저장됐고 알림은 안 켠 상태에서 다시 열면 이름 단계부터, 이름 칸은 저장된 값으로 채워짐. 배송 정보를 이미 저장했으면 폼에 값이 채워짐. (Task 8 컴포넌트 테스트 `resume-prefilled`)

---

### Task 1: 배송 정보 — 표·RPC·공유 검증 규칙

**Files:**
- Create: `supabase/migrations/20261220000001_0010_member_shipping.sql`
- Create: `apps/web/src/domain/shipping.ts`, `apps/web/src/domain/shipping.test.ts`
- Create: `apps/web/src/domain/scenarios/shipping-cases.json`
- Create: `scripts/gen-pgtap-shipping.mjs`, `supabase/tests/scenarios/shipping.test.sql`(생성물)
- Create: `supabase/tests/phase1_shipping_rls.test.sql`
- Modify: 루트 `package.json`의 `gen:pgtap` → 두 생성기를 차례로 실행
- Modify: `apps/web/src/domain/types.ts` (`FAIL_KEYS`에 `error.badShipping`), `apps/web/src/i18n/{ko,en}.ts`

**Interfaces:**
- Produces (DB): 표 `public.member_shipping` (스펙 6.2 그대로), RPC `public.save_shipping(p_recipient_name text, p_phone text, p_address text, p_address_detail text) returns void`, `public.clear_shipping() returns void`. 둘 다 `authenticated`만 execute. 저장 전 trim, 상세 주소가 빈칸이면 null. 위반 시 `error.badShipping`, 미인증 `42501`.
- Produces (TS): `type ShippingInput = { recipientName: string; phone: string; address: string; addressDetail: string }`, `function normalizeShipping(i: ShippingInput): ShippingInput` (trim), `function validateShipping(i: ShippingInput): { ok: true } | { ok: false; field: 'recipientName' | 'phone' | 'address' | 'addressDetail' }`.
- 규칙(스펙 6.1): 받는 사람 1~30자, 전화 `^[0-9+()\- ]+$` + 숫자 7~15개, 주소 1~200자, 상세 0~100자. 글자 수는 trim 후 `char_length`(TS는 `[...s].length`).

- [ ] **Step 1:** `shipping-cases.json` 작성. 형식 `{ "cases": [{ "id": "...", "input": {recipientName, phone, address, addressDetail}, "ok": true | false, "field"?: "..." }] }`. 최소 케이스: `hk-phone`(`+852 9123 4567` ok), `seoul-paren`(`(02) 123-4567` ok), `us-phone`(`+1 416-555-0199` ok), `phone-6digits`(`12-3456` → phone), `phone-16digits` → phone, `phone-letter`(`010-1234-abcd` → phone), `name-empty-after-trim`(`"   "` → recipientName), `name-31` → recipientName, `name-30` ok, `address-201` → address, `detail-101` → addressDetail, `detail-empty` ok, `korean-chars-count`(받는 사람 한글 30자 ok).
- [ ] **Step 2:** `shipping.test.ts` — JSON을 읽어 케이스마다 `validateShipping(normalizeShipping(input))`가 `ok`/`field`와 같은지 `it.each`. 실행 `cd apps/web && npx vitest run src/domain/shipping.test.ts` → FAIL (모듈 없음).
- [ ] **Step 3:** `shipping.ts` 구현 → 같은 명령 PASS.
- [ ] **Step 4:** `gen-pgtap-shipping.mjs` — 같은 JSON으로 `supabase/tests/scenarios/shipping.test.sql` 생성. 가상 유저 1명(보리, 고정 uuid)으로 `set local role authenticated` + jwt claims 후, ok 케이스는 `lives_ok(save_shipping(...))`, 실패 케이스는 `throws_ok(..., 'P0001', 'error.badShipping')`. 출력은 결정적. `package.json` `gen:pgtap`을 `node scripts/gen-pgtap-scenarios.mjs && node scripts/gen-pgtap-shipping.mjs`로.
- [ ] **Step 5:** `phase1_shipping_rls.test.sql` 작성: 본인 SELECT 1행 / 남의 행 0행 / 관리자(active admin)도 남의 행 0행 / pending도 `save_shipping` 가능 / 클라이언트 `insert`·`update`·`delete` on `member_shipping` → `42501` / 미인증(`anon`)으로 `save_shipping` 거부 / `clear_shipping` 후 0행 / 저장 값이 trim되고 빈 상세 주소는 null.
- [ ] **Step 6:** `npm run gen:pgtap && supabase db reset && supabase test db` → 새 테스트 FAIL (표 없음).
- [ ] **Step 7:** 마이그레이션 0010 작성 (표, RLS: 본인 select 정책만, `grant select` to authenticated, `service_role`에 select, RPC 2개). `members`의 `on delete cascade` 유지.
- [ ] **Step 8:** `supabase db reset && supabase test db` → 전부 PASS. `FAIL_KEYS`·ko/en에 `error.badShipping` ("배송 정보를 다시 확인해 주세요" / "Please check your delivery details") 추가, `npm test` PASS.
- [ ] **Step 9:** Commit `feat(db): 배송 정보 표와 저장 RPC (본인만 열람)`.

### Task 2: 온보딩 완료·승인 RPC와 발신함 표

**Files:**
- Create: `supabase/migrations/20261220000002_0011_onboarding_outbox.sql`
- Create: `supabase/tests/phase1_onboarding.test.sql`
- Modify: `apps/web/src/domain/types.ts` (`error.notAdmin`), `apps/web/src/i18n/{ko,en}.ts`, `supabase/seed.sql`

**Interfaces:**
- Produces (DB):
  - `members.onboarded_at timestamptz` (클라이언트 UPDATE 권한 없음). 마이그레이션에서 `update public.members set onboarded_at = created_at where status = 'active'`.
  - 타입 `public.push_kind` (`'member_waiting','member_approved'`), `public.outbox_status` (`'pending','sent','failed','skipped'`), 표 `public.push_outbox` (스펙 7.1 + `claimed_at timestamptz` 한 칸 추가: 동시 호출 중복 방지용) + 인덱스 `(status, send_after)`. `anon`·`authenticated` 권한 없음, `service_role`에 select/update.
  - 내부 `public._enqueue_push(p_recipient uuid, p_kind public.push_kind, p_params jsonb) returns bigint` — 모든 클라이언트 역할에서 execute 회수.
  - `public.finish_onboarding() returns void` — 스펙 8장. 관리자 = `role='admin' and status='active'`. params `{"name": <display_name>}`.
  - `public.approve_member(p_member_id uuid) returns void` — 관리자 아님 `error.notAdmin`, 대상 없음 `error.notFound`, pending 아님 `error.badState`. 대상 행 `for update` → `status='active'` → `events`(type `MEMBER_APPROVED`, `book_id` null, `actor_id` 관리자, `to_id` 대상) → `_enqueue_push(대상, 'member_approved', '{}')`.
  - `public.admin_member_overview() returns table(id uuid, display_name text, status public.member_status, created_at timestamptz, onboarded_at timestamptz, installed_at timestamptz, has_push boolean, push_tested_at timestamptz)` — 관리자 아님 `error.notAdmin`. `created_at` 순.
  - `alter publication supabase_realtime add table public.members`.

- [ ] **Step 1:** `phase1_onboarding.test.sql` 작성. 케이스: pending `finish_onboarding` 첫 호출 → `onboarded_at` 채워짐 + `push_outbox`에 관리자 수(시드 외 테스트 안에서 관리자 1명)만큼 `member_waiting` 행, params name 일치 / 두 번째 호출 → 행 증가 0 / active가 첫 호출 → 0행 / `approve-then-finish`: 승인 후 `finish_onboarding` → `member_waiting` 0행 / 비관리자 `approve_member` → `error.notAdmin` / 대상이 active → `error.badState` / 없는 uuid → `error.notFound` / 성공 시 status active + `MEMBER_APPROVED` 이벤트 1개 + `member_approved` 행 1개 / authenticated가 `push_outbox` select·insert → `42501` / `_enqueue_push` 직접 호출 → `42501` / `admin_member_overview` 비관리자 → `error.notAdmin`, 관리자 → 행 수와 `has_push`(구독 있는 멤버만 true) / 클라이언트가 `update members set onboarded_at` → `42501` / 마이그레이션 backfill은 `select` 로 active 시드 행의 `onboarded_at is not null` 확인.
- [ ] **Step 2:** `supabase db reset && supabase test db` → FAIL.
- [ ] **Step 3:** 마이그레이션 0011 작성 (위 Interfaces). 발신 트리거는 Task 3에서.
- [ ] **Step 4:** `supabase db reset && supabase test db` → PASS. 시드: 모모·두부·콩이는 active+`onboarded_at`, 밤톨은 pending+`onboarded_at` 있음(관리 화면 확인용).
- [ ] **Step 5:** `error.notAdmin` ("관리하는 사람만 할 수 있어요" / "Only the organizer can do this") 추가, `npm test` PASS.
- [ ] **Step 6:** Commit `feat(db): 온보딩 완료·멤버 승인 RPC와 알림 발신함 표`.

### Task 3: 발신함 발송 (pg_net 트리거·잡기 함수·pg_cron 재시도)

**Files:**
- Create: `supabase/migrations/20261220000003_0012_outbox_dispatch.sql`
- Create: `supabase/tests/phase1_outbox_dispatch.test.sql`
- Modify: `supabase/seed.sql` (로컬 Vault 더미 값)

**Interfaces:**
- Consumes: `public.push_outbox` (Task 2).
- Produces (DB):
  - `create extension if not exists pg_net` / `pg_cron` (Supabase 표준 스키마 `extensions`·`cron`).
  - Vault 이름 3개 (값은 마이그레이션에 없음): `outbox_function_url`(send-push 주소), `outbox_secret`(공유 비밀 값), `outbox_auth`(게이트웨이 통과용 `Authorization` Bearer 값 = 프로젝트 anon 키).
  - `public._dispatch_outbox(p_id bigint) returns void` — Vault에서 세 값을 읽어 하나라도 없으면 **조용히 return**. 있으면 `net.http_post(url, body := {"outboxId": p_id}, headers := {"Content-Type","Authorization","x-outbox-secret"})`. 클라이언트 역할 execute 회수.
  - 트리거 `push_outbox_dispatch` (`after insert for each row`) → `_dispatch_outbox(new.id)`. 예외가 나도 원 트랜잭션을 깨지 않도록 `exception when others then` 경고만.
  - `public.claim_outbox(p_id bigint) returns setof public.push_outbox` — 조건부 UPDATE 한 번(`set attempts = attempts + 1, claimed_at = now()`, 조건: `send_after <= now()` and `status in ('pending','failed')` and `attempts < 3` and (`claimed_at is null` or `claimed_at < now() - interval '30 seconds'`)) `returning *`. 30초 안의 두 번째 호출은 0행. `service_role`만 execute.
  - `public.finish_outbox(p_id bigint, p_status public.outbox_status, p_error text) returns void` — status·`last_error`·`sent_at`(sent일 때) 기록. `service_role`만.
  - `public.retry_outbox() returns int` — `claim_outbox`와 같은 잡기 조건 + `created_at < now() - interval '30 seconds'`인 행마다 `_dispatch_outbox`, 건수 반환. `cron.schedule('outbox-retry', '* * * * *', 'select public.retry_outbox()')`.

- [ ] **Step 1:** `phase1_outbox_dispatch.test.sql` 작성. 케이스: `no-secret-still-commits` (Vault 비움 → `approve_member` 성공, outbox 행 pending, `net.http_request_queue` 증가 0) / Vault 값 넣은 뒤 `_enqueue_push` → `net.http_request_queue`에 1건, body에 `outboxId`, 헤더에 `x-outbox-secret` / `claim_outbox` 첫 호출 1행(attempts 1), 곧바로 두 번째 호출 0행(`claimed_at` 30초) / `claimed_at`을 31초 전으로 돌리면 다시 잡힘(attempts 2, 멈춘 행 재시도) / `finish_outbox(id,'sent',null)` 후 `claim_outbox` 0행 / attempts 3인 행 0행 / `skipped` 행 0행 / `send_after` 미래 행 0행 / `retry_outbox()`가 30초 지난 pending·failed(attempts<3)만 세어 반환 / authenticated가 `claim_outbox`·`finish_outbox`·`retry_outbox`·`_dispatch_outbox` → `42501` / `cron.job`에 `outbox-retry` 존재.
- [ ] **Step 2:** `supabase db reset && supabase test db` → FAIL.
- [ ] **Step 3:** 마이그레이션 0012 작성.
- [ ] **Step 4:** `supabase/seed.sql`에 로컬 더미 Vault 값 (`vault.create_secret`): url `http://host.docker.internal:54321/functions/v1/send-push`, secret `local-outbox-secret`, auth는 로컬 anon 키 문자열(`supabase status` 값, 로컬 고정). 주석으로 "로컬 전용, 원격엔 Lois가 Vault에 직접".
- [ ] **Step 5:** `supabase db reset && supabase test db` → PASS (테스트는 Vault를 스스로 비우고/채우므로 시드에 의존하지 않게).
- [ ] **Step 6:** Commit `feat(db): 발신함 발송 트리거·잡기·재시도`.

### Task 4: `send-push` 발신함 모드

**Files:**
- Modify: `supabase/functions/_shared/push-result.ts` (+ `.test.ts`), `supabase/functions/_shared/push-i18n.ts` (+ `.test.ts`), `supabase/functions/send-push/index.ts`
- Create: `supabase/functions/_shared/outbox.ts`, `supabase/functions/_shared/outbox.test.ts`
- Modify: `.env.example` (`OUTBOX_SECRET=` 추가), `supabase/functions/.env`는 gitignore 확인 후 로컬 값만

**Interfaces:**
- Consumes: `claim_outbox`, `finish_outbox` (Task 3).
- Produces:
  - `type SendPushRequest = { kind: 'test'; delaySeconds: 0 | 10 } | { outboxId: number }` — `parseSendPushRequest`가 둘 다 파싱 (`outboxId`는 양의 정수만).
  - `type PushKind = 'test' | 'member_waiting' | 'member_approved'`, `pushText(kind, locale, params?: Record<string, string>)` — `{name}` 치환. 문구는 스펙 7.3 표.
  - `outbox.ts`: `function secretMatches(header: string | null, expected: string): boolean` (길이 다르면 false, 상수 시간 비교), `function outboxUrl(kind: 'member_waiting' | 'member_approved'): string` (`/admin`, `/`), `function outboxResult(counts: { ok: number; gone: number; failed: number; subs: number }): { status: 'sent' | 'skipped' | 'failed'; error: string | null }` (구독 0 → skipped, ok ≥1 → sent, 그 외 failed + `"all_failed"`).
- 흐름(`index.ts`): `outboxId` 요청이면 사용자 JWT 검사 대신 `x-outbox-secret`을 `OUTBOX_SECRET`과 비교(불일치 401) → service_role로 `claim_outbox` (0행이면 200 `{skipped:true}`) → 받는 사람 `members.locale`·구독 조회 → 발송(기존 410/404 정리 재사용) → `finish_outbox`. payload `url`은 `outboxUrl`. 로그에 params·endpoint 남기지 않음. 기존 `kind:'test'` 경로는 그대로.

- [ ] **Step 1:** 테스트 먼저: `push-result.test.ts`에 `{outboxId: 5}` ok, `{outboxId: 0}`·`{outboxId: "5"}`·`{outboxId: 1.5}` null / `push-i18n.test.ts`에 두 kind의 ko/en, `{name}` 치환 / `outbox.test.ts`에 `secretMatches`(같음·다름·null·길이 다름), `outboxUrl`, `outboxResult` 세 갈래. `npm run test:functions` → FAIL.
- [ ] **Step 2:** 구현 → `npm run test:functions && npm run check:functions` PASS.
- [ ] **Step 3:** 로컬 종단 확인: `supabase start` → `supabase functions serve --env-file supabase/functions/.env` → psql로 보리에게 테스트 구독 행(가짜 endpoint) 넣고 `select public._enqueue_push('<보리>','member_approved','{}')` → 몇 초 뒤 해당 행이 `failed`(가짜 endpoint) 또는 구독 없으면 `skipped`로 바뀌는지 확인. 결과를 커밋 메시지 본문에 한 줄.
- [ ] **Step 4:** Commit `feat(push): send-push가 발신함 행을 받아 보냄`.

### Task 5: 입구 판정과 iOS 버전 고치기

**Files:**
- Modify: `apps/web/src/onboarding/env.ts`, `apps/web/src/onboarding/env.test.ts`, `apps/web/src/onboarding/ua-fixtures.ts`
- Create: `apps/web/src/onboarding/entry.ts`, `apps/web/src/onboarding/entry.test.ts`

**Interfaces:**
- Consumes: `Env`, `onboardingScreen` (기존).
- Produces:
  - `detectIosVersion`이 `Version/(\d+)\.(\d+)`를 **먼저**, 없으면 `OS (\d+)_(\d+)`.
  - `function shareMenuStyle(env: Env): 'toolbar' | 'menu'` — iOS major ≥ 26 → `'menu'`, 그 외·버전 모름 → `'toolbar'` (스펙 5.3 [내 판단], A4 기록 후 조정).
  - ```ts
    type EntryInput = {
      env: Env
      skippedInstall: boolean            // "추가하지 않고 그냥 볼게요" (localStorage)
      loggedIn: boolean
      member: { status: 'pending' | 'active' | 'removed'; onboardedAt: string | null } | null
    }
    type Entry =
      | { kind: 'install'; screen: 'A' | 'A_PRIME' | 'B'; oldIos: boolean }
      | { kind: 'login'; oldIos: boolean; installBanner: boolean }
      | { kind: 'onboarding'; installBanner: boolean }
      | { kind: 'waiting'; installBanner: boolean }
      | { kind: 'blocked' }              // removed
      | { kind: 'app'; installBanner: boolean }
    function decideEntry(i: EntryInput): Entry
    ```
  - 순서: (1) 홈 화면 앱 아님 && iOS && !skippedInstall → `install`(A/A'/B는 `onboardingScreen`), 인앱(A)은 skippedInstall과 무관하게 항상 `install`. (2) 미로그인 → `login`. (3) member null(트리거 직후 지연) → `onboarding`. (4) removed → `blocked`. (5) active → `app`. (6) pending && onboardedAt null → `onboarding`. (7) pending → `waiting`. `installBanner` = iOS이고 홈 화면 앱이 아님.
  - 온보딩 안의 단계(이름/알림/배송)는 DB에 저장하지 않는다 — 화면이 이름 단계부터 시작하고 저장된 값으로 채운다 (Task 8).

- [ ] **Step 1:** `ua-fixtures.ts`에 `OS 18_7` + `Version/26.1` UA 추가, `env.test.ts`에 `iosVersion = {26,1}`, `shareMenuStyle` 케이스. `entry.test.ts`에 `it.each` 표: `instagram-inapp`, `instagram-even-if-skipped`, `chrome-ios`(A_PRIME), `safari-not-installed`(B), `safari-skipped-login`(login+banner), `android-login`(banner false), `standalone-logged-out`, `member-null`, `removed`, `active-without-onboarded`(app), `pending-not-onboarded`, `pending-onboarded`(waiting), `active`, `old-ios-flag`. `cd apps/web && npx vitest run src/onboarding` → FAIL.
- [ ] **Step 2:** 구현 → PASS. 0단계 `Check.tsx`가 쓰는 `onboardingScreen` 결과가 바뀌지 않는지 기존 테스트로 확인.
- [ ] **Step 3:** Commit `feat(onboarding): 입구 판정 decideEntry, iOS 버전은 Version/ 우선`.

### Task 6: 앱 뼈대 — 라우터·쿼리·내 멤버 정보·Realtime

**Files:**
- Modify: `apps/web/package.json` (`react-router`, `@tanstack/react-query` 추가), `apps/web/src/main.tsx`, `apps/web/src/App.tsx`, `apps/web/src/App.test.tsx`
- Create: `apps/web/src/lib/members.ts`, `apps/web/src/lib/members.test.ts`, `apps/web/src/lib/queries.ts`, `apps/web/src/lib/realtime.ts`
- Create: `apps/web/src/onboarding/EntryGate.tsx`, `apps/web/src/onboarding/EntryGate.test.tsx`

**Interfaces:**
- Consumes: `decideEntry` (Task 5), `watchSession`·`syncMemberOnEnter` (기존 `lib/auth.ts`), RPC들 (Task 1·2).
- Produces:
  - `lib/members.ts` (supabase 호출 얇은 래퍼, 실패는 `RpcError { key: FailKey | 'error.unknown' }`로 변환):
    `fetchMe(): Promise<Me | null>` (`Me = { id; displayName; role; status; onboardedAt; pushTestedAt }`), `updateDisplayName(name: string): Promise<void>`, `finishOnboarding(): Promise<void>`, `fetchMyShipping(): Promise<Shipping | null>`, `saveShipping(i: ShippingInput): Promise<void>`, `clearShipping(): Promise<void>`, `approveMember(id: string): Promise<void>`, `fetchMemberOverview(): Promise<MemberOverview[]>`.
  - `lib/queries.ts`: 쿼리 키 상수 `qk = { me: ['me'], shipping: ['shipping'], overview: ['overview'] } as const`, 훅 `useMe()`, `useMyShipping()`, `useMemberOverview(enabled: boolean)`.
  - `lib/realtime.ts`: `subscribeMembers(onChange: () => void): () => void` — `members` 표 변경 구독. `EntryGate`가 `qk.me`·`qk.overview` 무효화에 씀.
  - `blocked`(removed)는 "지금은 참여할 수 없어요" 한 줄 화면 + 로그아웃 (키 `entry.blocked`).
  - `EntryGate`: env·localStorage(`lrc.skippedInstall`)·세션·`useMe`로 `decideEntry` 호출 → 해당 화면 렌더. `app`일 때만 `<Outlet/>`.
  - 라우트: `/check`(기존, 게이트 밖), `/`(Home), `/me`, `/admin`(관리자 아니면 `/`로). 화면 컴포넌트는 Task 7~9에서 채우고 이 태스크에선 자리표시.
  - 오류 문구: `t(err.key)`; 알 수 없는 오류는 `error.unknown` ("잠깐 문제가 생겼어요. 다시 해 주세요" / "Something went wrong. Please try again") 추가.

- [ ] **Step 1:** `members.test.ts` — supabase 모의(기존 `functions.test.ts` 패턴)로 RPC 이름·인자 매핑, `P0001` 메시지 → `RpcError.key`, 모르는 메시지 → `error.unknown`. `EntryGate.test.tsx` — `decideEntry` 결과별로 올바른 자리표시 화면이 뜨는지 (모의 훅). FAIL 확인.
- [ ] **Step 2:** 의존성 설치(`npm install -w apps/web react-router @tanstack/react-query`), 구현 → `npm test && npm run typecheck && npm run lint` PASS.
- [ ] **Step 3:** Commit `feat(web): 라우터·TanStack Query·입구 게이트·members Realtime`.

### Task 7: 설치 안내 화면 A / A' / B

**Files:**
- Create: `apps/web/src/onboarding/ScreenOpenInSafari.tsx` (A·A'), `apps/web/src/onboarding/ScreenAddToHome.tsx` (B), 각 `.test.tsx`
- Create: `apps/web/src/onboarding/flags.ts`
- Create: `apps/web/public/onboarding/*.svg` (인스타 `···`, 외부 브라우저 메뉴, Safari 주소창 붙여넣기, 공유 버튼 하단형, 공유 버튼 `···`형, 홈 화면에 추가, 추가 버튼, 홈 화면 아이콘)
- Modify: `apps/web/src/i18n/{ko,en}.ts`

**Interfaces:**
- Consumes: `Entry`의 `screen`·`oldIos`, `Env.inApp`, `shareMenuStyle`.
- Produces: `flags.ts`의 `export const SAFARI_SCHEME_BUTTON = false` (D2 통과 시 true). B의 "그냥 볼게요"는 `localStorage['lrc.skippedInstall'] = '1'` 후 게이트 재평가.

- [ ] **Step 1:** 테스트: A — 인앱 이름별 제목 문구(instagram/kakaotalk), `SAFARI_SCHEME_BUTTON=false`면 [Safari로 열기] 없음, [주소 복사하기] 누르면 `navigator.clipboard.writeText(location.href)` 호출 + 복사됨 안내 / A' — 방법 3만 / B — 로그인 버튼 **없음**, `shareMenuStyle`에 따라 그림 세트 다름, "그냥 볼게요" → localStorage 기록 / `oldIos`면 업데이트 안내 한 줄 / 화면 텍스트에 금지어("브라우저","PWA","웹앱","캐시","권한","서버") 없음(ko·en 사전 값 전체를 검사하는 테스트를 `i18n.test.ts`에 추가, `check.` 키는 제외). FAIL 확인.
- [ ] **Step 2:** 구현 (문구는 기획안 4.2·4.3, SVG는 단순 일러스트, 하단 화살표 애니메이션은 `prefers-reduced-motion`이면 정지) → `npm test && npm run typecheck && npm run lint` PASS.
- [ ] **Step 3:** Commit `feat(onboarding): 설치 안내 화면 A/A'/B와 1차 그림`.

### Task 8: 화면 C — 환영·로그인·이름·알림·배송 정보·승인 대기

**Files:**
- Create: `apps/web/src/onboarding/ScreenWelcomeLogin.tsx`, `apps/web/src/onboarding/OnboardingSteps.tsx`, `apps/web/src/onboarding/ScreenWaiting.tsx`, 각 `.test.tsx`
- Create: `apps/web/src/components/ShippingForm.tsx`, `ShippingForm.test.tsx`, `apps/web/src/components/PushControls.tsx`, `PushControls.test.tsx`, `apps/web/src/components/NameField.tsx`
- Modify: `apps/web/src/i18n/{ko,en}.ts`

**Interfaces:**
- Consumes: `signInWithGoogle`·`sendEmailCode`·`verifyEmailCode`·`signOut`·`markPushReceived` (기존 auth), `enablePush`·`sendTestPush` (기존 push), `lib/members.ts`·`queries.ts` (Task 6), `validateShipping`·`normalizeShipping` (Task 1).
- Produces (Task 9가 재사용):
  - `ShippingForm({ initial: Shipping | null; onSaved: () => void; onSkip?: () => void; skipLabelKey?: MessageKey })` — 네 칸, 전화 `inputMode="tel"`, 주소 안내 "본가 주소를 적어 주세요", 위반 칸에 안내, 저장은 `saveShipping`.
  - `PushControls()` — 상태(켜짐/꺼짐/이 기기에서 못 받음) + [알림 켜기] 또는 [테스트 알림 보내기] → "알림 왔나요?" [받았어요](`markPushReceived`). 거부 시 설정 안내 그림.
  - `NameField({ initial: string; onSaved: () => void })` — 1~20자, `updateDisplayName`.
- `OnboardingSteps`: 단계 `name → push → shipping`, 항상 `name`부터, 각 단계 [다음]. 배송 단계 [저장하고 다음]/[나중에 할게요] 둘 다 `finishOnboarding()` 후 `qk.me` 무효화 → 게이트가 `waiting`(또는 `app`)으로.
- `ScreenWaiting`: 안내 문구(관리자 이름 없음) + `PushControls` + [배송 정보 고치기](`ShippingForm` 펼침) + 이름 바꾸기 + 로그아웃. 승인은 Realtime으로 게이트가 처리.

- [ ] **Step 1:** 테스트: 로그인 화면에 Google 버튼 + 이메일 코드(6자리 숫자만 입력) / `OnboardingSteps` `resume-prefilled`(저장된 이름·배송 값이 채워져 있음) / 배송 [나중에 할게요]도 `finishOnboarding` 호출 / `ShippingForm` 위반 칸 안내(`phone-letter` 케이스), 정상 저장 시 `saveShipping` 인자 trim / `PushControls` 거부 시 설정 안내, 미지원 기기 문구 / `ScreenWaiting`에 책장 링크 없음. FAIL 확인.
- [ ] **Step 2:** 구현 → `npm test && npm run typecheck && npm run lint` PASS.
- [ ] **Step 3:** Commit `feat(onboarding): 화면 C 단계와 승인 대기`.

### Task 9: 나 화면과 관리 화면

**Files:**
- Create: `apps/web/src/pages/Me.tsx`, `Me.test.tsx`, `apps/web/src/pages/Admin.tsx`, `Admin.test.tsx`
- Modify: `apps/web/src/pages/Home.tsx` (자리표시 홈: 앱 이름 + [나] 링크, 0단계 `/check` 링크는 관리자에게만), `apps/web/src/lib/push-payload.ts` (`FALLBACK_URL`을 `/`로, 테스트 갱신), `apps/web/src/i18n/{ko,en}.ts`

**Interfaces:**
- Consumes: `NameField`·`PushControls`·`ShippingForm` (Task 8), `useMyShipping`·`useMemberOverview`·`approveMember`·`clearShipping` (Task 6).
- Produces: 초대 메시지 `function inviteMessage(origin: string, locale: Locale): string` in `apps/web/src/pages/invite.ts` (+ test) — 기획안 4.5 템플릿, 링크 = origin.

- [ ] **Step 1:** 테스트: Me — 배송 정보 있으면 요약(받는 사람·전화·주소+상세)과 [고치기]/[지우기], 없으면 [입력하기]; 관리자만 [관리] 보임; 로그아웃 / Admin — 비관리자 접근 시 `/`로; 승인 대기 목록은 pending+onboarded, 아래 회색 "아직 가입 중"(pending+onboarded null, [승인] + 경고 문구); [승인] → `approveMember` 후 `qk.overview` 무효화; 설치 상태 세 칸(✅/—); [초대 메시지 복사] → clipboard에 `inviteMessage` / `inviteMessage` ko·en에 origin 포함. FAIL 확인.
- [ ] **Step 2:** 구현 → `npm test && npm run typecheck && npm run lint` PASS.
- [ ] **Step 3:** Commit `feat(web): 나 화면과 관리 화면(승인·설치 상태·초대 메시지)`.

### Task 10: 타입 재생성·문서·전체 검증·배포 체크리스트

**Files:**
- Modify: `apps/web/src/lib/database.types.ts` (생성), `docs/db-schema.md` (3장 `members.onboarded_at`·`member_shipping`·`push_outbox`, 6장 RPC 표에 `finish_onboarding`·`approve_member` 실제 시그니처·`save_shipping`·`clear_shipping`·`admin_member_overview`·발신함 내부 함수, 7장 RLS 표, 실패 키), `docs/phase0-checklist.md` (실기기 항목 3개 추가: 새 계정 온보딩 끝까지 / 승인 알림 수신 / 대기 화면이 승인 즉시 홈으로), `CLAUDE.md` (확정 결정에 배송 정보 항목·발신함 한 줄), `.env.example`
- Create: `docs/deploy/2026-12-20-phase1-onboarding.md` — Lois 확인용 원격 반영 체크리스트

- [ ] **Step 1:** `supabase gen types typescript --local > apps/web/src/lib/database.types.ts` → `npm run typecheck` PASS, 손으로 만든 타입과 어긋나면 생성 타입 기준으로 고침.
- [ ] **Step 2:** 문서 갱신 (위 목록).
- [ ] **Step 3:** 배포 체크리스트 작성: ① 운영 DB에서 Lois 행 `role='admin'` 확인 ② `supabase db push` (0010~0012) ③ Vault에 `outbox_function_url`·`outbox_secret`·`outbox_auth` 등록 ④ `supabase secrets set OUTBOX_SECRET=…` ⑤ `supabase functions deploy send-push` ⑥ 웹 배포(main merge 시 Actions) ⑦ Lois 폰으로 테스트 계정 온보딩 → 승인 알림 확인 ⑧ `select status, count(*) from push_outbox group by 1`. 각 단계에 되돌리는 방법 한 줄.
- [ ] **Step 4:** 전체 검증 (verification-before-completion): `npm test`, `npm run typecheck`, `npm run lint`, `npm run test:scripts`, `npm run gen:pgtap && git status --porcelain supabase/tests/scenarios`(빈 출력), `npm run check:functions && npm run test:functions`, `supabase db reset && supabase test db` 전부 통과. 로컬에서 `npm run dev` + 새 계정 → 온보딩 → 관리자(보리) 승인 → `push_outbox` 행 `sent`/`skipped` 확인.
- [ ] **Step 5:** Commit `docs: 1단계-2 스키마·RPC·실기기 항목·배포 체크리스트`.
