# 1단계-3c-2 책 알림·알림 배지 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 책 버튼(다 읽었어요·읽고 싶어요·받았어요·신청 취소·돌려받기·책 등록)이 눌리면 알려야 할 친구에게 알림이 가고, 모든 알림의 앱 아이콘 숫자가 받는 사람의 "받을 책 수"가 되게 한다.

**Architecture:** 검증이 끝난 책 RPC는 건드리지 않는다. `events` 표에 AFTER INSERT 트리거 하나(`_events_push`)를 달아, 기록 종류와 그 순간의 기록 값(`from_id`·`to_id`·`actor_id`·`payload.book`)으로 받는 사람과 알림 종류를 정하고 기존 발신함(`_enqueue_push`)에 넣는다. 문구는 보낼 때 `send-push`가 받는 사람 언어로 만들고(한국어 조사 포함), 배지 숫자는 새 DB 함수 `incoming_count`로 센다. 이 함수와 웹의 `incomingCount`는 같은 사례 표(JSON)로 테스트한다.

**Tech Stack:** Supabase Postgres(plpgsql 트리거, pgTAP), Deno Edge Function(`send-push`, `deno test`), Node 생성 스크립트(`scripts/gen-pgtap-*.mjs`), vitest.

**Spec:** `docs/superpowers/specs/2026-12-22-phase1-3c-home-push-design.md` — 이 계획은 **5장(5.1~5.4)과 6장의 알림·배지 부분**만 다룬다. 3c-1(홈·`incomingCount`·0017)은 main에 반영됨.

## Global Constraints
- 책 RPC 본문은 고치지 않는다. 알림은 `events` 트리거 하나에서만 만든다 (Lois 확정 A안).
- 알림은 바로 보낸다 (`send_after` 기본값 그대로). 밤 시간 모으기 없음 (Lois 확정).
- 받는 사람이 기록을 남긴 본인(`actor_id`)이면 보내지 않는다. 받는 사람이 `status = 'active'` 멤버가 아니면 보내지 않는다. 한 기록에서 같은 사람에게는 한 번만.
- 알림 넣기에서 오류가 나도 책 버튼(원래 트랜잭션)은 성공해야 한다. 트리거는 예외를 잡아 `raise warning`만 남긴다 (0012 `_push_outbox_dispatch`와 같은 방식).
- 받을 책 수 = `pass_to_id = 그 사람` 이고 상태가 `READY_TO_PASS`·`IN_TRANSIT`·`RETURNING`인 책 수. 웹 `incomingCount`와 DB `incoming_count`가 **같은 사례 표**로 테스트된다.
- 발신함 `params`에는 문구에 넣을 값(이름·제목)과 `book_id`(**문자열**)만. 배송 정보 등 개인정보 금지.
- 누르면 가는 곳: `book_received`·`book_registered`는 `/books/{book_id}`, 나머지 책 알림은 `/`. `book_id`가 숫자 문자열이 아니면 `/`.
- 문구는 `supabase/functions/_shared/push-i18n.ts`에 ko/en 둘 다. 개발 용어 금지. en은 이름에 조사 없이.
- 한국어 조사는 이름·제목 끝 글자로 고른다. 이/가, 을/를, (으)로 — 받침 없으면 가/를/로, 받침 있으면 이/을/으로, **ㄹ 받침은 로**. 끝 글자가 한글이 아니면 `이(가)`·`을(를)`·`(으)로`. 웹 `withSubject`(`apps/web/src/i18n/particle.ts`)와 같은 규칙.
- 새 `push_kind` 값은 **별도 마이그레이션 파일**에서 추가한다 (`alter type ... add value`는 같은 트랜잭션에서 쓸 수 없음).
- 시드·테스트 이름은 보리·모모·두부·콩이·밤톨만 (테스트용 접미사 붙인 변형 가능: 예 `보리P`).
- TypeScript `any` 금지. 시크릿·키를 코드나 로그에 넣지 않는다.
- 커밋은 작게, 한국어 한 줄 요약 + 이유, 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- 운영 반영(함수 배포, `db push --remote`, merge)은 계획에 없다. 끝난 뒤 Lois 확인.

## 알림 종류 (spec 5.2 → 이름)
| `push_kind` | 기록·조건 | 받는 사람 | params | 가는 곳 |
|---|---|---|---|---|
| `book_coming` | `FINISH`이고 `to_id` 있음 | `to_id` | from, title, book_id | `/` |
| 〃 | `CANCEL`이고 `payload.book.pass_to_id = actor_id`이고 `to_id` 있음 | `to_id` (새 받을 사람) | from, title, book_id | `/` |
| `book_receiver_changed` | 위 `CANCEL` 조건 | `from_id` (보유자) | to, title, book_id | `/` |
| `book_request_canceled` | `CANCEL`이고 `payload.book.pass_to_id = actor_id`이고 `to_id` 없음 | `from_id` | actor, title, book_id | `/` |
| `book_requested` | `REQUEST`이고 `to_id` 있고 `to_id ≠ from_id` | `from_id` | to, title, book_id | `/` |
| `book_received` | `RECEIVE` | `from_id` | to, title, book_id | `/books/{id}` |
| `book_reclaim` | `RECLAIM` | `from_id` | owner, title, book_id | `/` |
| `book_registered` | `REGISTER` | 활성 멤버 전원 | title, book_id | `/books/{id}` |

- `from`·`to`·`actor`·`owner`는 각각 `from_id`·`to_id`·`actor_id`·책의 `owner_id`인 멤버의 `display_name`. `title`은 `public.books.title` (트리거 순간의 값).
- 위에 없는 기록(`HOLD`, `SEPARATE_READ`, `ARCHIVE`, `EDIT`, `MEMBER_APPROVED` 등)과 조건에 안 맞는 경우는 알림 없음. 대기열 사람(받을 차례 아님)의 `CANCEL`은 `to_id`에 기존 받을 사람이 들어 있지만 `payload.book.pass_to_id ≠ actor_id`라서 알림 없음.

## 문구 (ko / en)
제목은 모두 `교환독서` / `Book Relay`. `{k:이}`=주격, `{k:을}`=목적격, `{k:로}`=방향 조사만 출력.

| kind | ko | en |
|---|---|---|
| `book_coming` | `📥 {from}{from:이} 『{title}』{title:을} 보내 줄 거예요` | `📥 {from} will send you "{title}"` |
| `book_requested` | `📦 {to}{to:이} 『{title}』{title:을} 읽고 싶대요. 보내 주세요` | `📦 {to} wants to read "{title}". Please send it` |
| `book_received` | `✅ {to}{to:이} 『{title}』{title:을} 받았어요` | `✅ {to} received "{title}"` |
| `book_receiver_changed` | `📦 『{title}』 받는 사람이 {to}{to:로} 바뀌었어요` | `📦 "{title}" now goes to {to}` |
| `book_request_canceled` | `📦 {actor}{actor:이} 『{title}』 신청을 취소했어요. 보내지 않아도 돼요` | `📦 {actor} canceled their request for "{title}". No need to send it` |
| `book_reclaim` | `🏠 {owner}{owner:이} 『{title}』{title:을} 돌려받고 싶대요. 돌려주세요` | `🏠 {owner} would like "{title}" back. Please return it` |
| `book_registered` | `📚 새 책 『{title}』{title:이} 등록됐어요` | `📚 New book "{title}" was added` |

## Review Focus
1. **알림 넣기가 실패해도 책 버튼은 성공** — 발신함 INSERT가 실패하게 만든 상태에서 `finish_reading`이 `lives_ok`이고 책 상태가 바뀐다. (Task 3 `push-error-keeps-rpc`)
2. **대기열 사람이 취소** — `to_id`가 채워져 있어도 알림 0건. (Task 3 `queue-cancel-silent`)
3. **승인 대기·비활성 멤버에게는 안 감** — 새 책 등록 때 pending 멤버는 발신함에 없다. (Task 3 `register-skips-pending`)
4. **영어·숫자로 끝나는 이름·제목** (`Dune`, `1984`) — 조사가 `을(를)`·`이(가)`로 나오고 `{title:을}` 같은 자리표시가 그대로 남지 않는다. (Task 2 `particle-non-hangul`, `pushText-fallback-particle`)
5. **배지 숫자를 못 셀 때** (`incoming_count` 오류, 함수가 DB보다 먼저 배포됨) — 알림은 배지 없이 그대로 간다. (Task 4 `badgeField-null`)

---

### Task 1: 받을 책 수 — DB 함수와 같은 사례 표 (마이그레이션 0018)

**Files:**
- Create: `supabase/migrations/20261222000003_0018_book_push_kinds.sql`
- Create: `apps/web/src/domain/scenarios/incoming-cases.json`
- Create: `scripts/gen-pgtap-incoming.mjs`
- Create (생성됨): `supabase/tests/scenarios/incoming.test.sql`
- Modify: `apps/web/src/domain/home.test.ts` (JSON 사례 반복 테스트 추가)
- Modify: `package.json` (`gen:pgtap`에 `&& node scripts/gen-pgtap-incoming.mjs` 추가)

**Interfaces:**
- Produces: SQL `public.incoming_count(p_member uuid) returns int` — `security definer`, `set search_path = ''`, `stable`. `execute`는 `service_role`만 (`public, anon, authenticated`에서 revoke).
- Produces: `push_kind` 값 7개: `book_coming`, `book_requested`, `book_received`, `book_receiver_changed`, `book_request_canceled`, `book_reclaim`, `book_registered` (이 파일에서 `alter type public.push_kind add value if not exists ...`).
- Produces: JSON 형식 `{ "cases": [{ "id": string, "me": "bori"|"momo"|"dubu"|"kongi"|"bamtol", "books": [{ "status": BookStatus, "holder": Nick, "passTo": Nick|null }], "expected": number }] }`.

- [ ] **Step 1: 사례 표 작성** — `incoming-cases.json`에 최소 이 사례들 (me = `bori`):
  - `ready-to-pass-mine`: READY_TO_PASS, holder momo, passTo bori → 1
  - `in-transit-mine`: IN_TRANSIT, holder momo, passTo bori → 1
  - `returning-mine`: RETURNING, holder momo, passTo bori → 1
  - `reading-with-passto-mine`: READING, holder momo, passTo bori → 0
  - `holding`: HOLDING, holder momo, passTo null → 0
  - `others-incoming`: READY_TO_PASS, holder momo, passTo dubu → 0
  - `mixed`: 위 READY_TO_PASS·RETURNING·READING(passTo bori)·others 네 권 → 2

- [ ] **Step 2: 웹 테스트 추가 (`home.test.ts`)**

```ts
import cases from './scenarios/incoming-cases.json'
describe('incomingCount — 공유 사례 표 (DB incoming_count와 같음)', () => {
  it.each(cases.cases)('$id', (c) => {
    expect(incomingCount(lib(c.books.map(/* 기존 테스트의 책 만드는 도우미로 변환 */)), c.me)).toBe(c.expected)
  })
})
```
  기존 `home.test.ts`의 책 만드는 도우미를 그대로 쓴다. 실행: `cd apps/web && npx vitest run src/domain/home.test.ts` → PASS (웹 함수는 이미 있음 — 사례 표가 웹 정의와 맞는지 먼저 확인하는 단계).

- [ ] **Step 3: 생성기 작성** — `scripts/gen-pgtap-incoming.mjs`는 `gen-pgtap-shipping.mjs`와 같은 구조(결정적 출력, `--input`/`--out`, 헤더 `-- 생성 파일: 직접 고치지 마세요.`). 사례마다: 가상 멤버 5명(고정 uuid)을 `auth.users`에 넣고 `members`를 active로, 책들을 `public.books`에 직접 INSERT(`phase1_views.test.sql`의 직접 삽입 방식 참고), `select is(public.incoming_count(<me uuid>), <expected>, '<id>')`. 사례 사이에는 그 사례의 책을 지운다. `begin; select plan(N); … select * from finish(); rollback;`.

- [ ] **Step 4: 생성하고 실패 확인** — `node scripts/gen-pgtap-incoming.mjs && supabase test db` → `incoming.test.sql` FAIL (`function public.incoming_count(uuid) does not exist`).

- [ ] **Step 5: 마이그레이션 0018 작성** — 새 `push_kind` 값 7개 + `incoming_count`. 본문은 `select count(*)::int from public.books where pass_to_id = p_member and status in ('READY_TO_PASS','IN_TRANSIT','RETURNING')`.

- [ ] **Step 6: 통과 확인** — `supabase db reset && supabase test db` → 전부 PASS. `npm run gen:pgtap && git status --porcelain supabase/tests/scenarios` → 출력 없음(생성물과 커밋본이 같음).

- [ ] **Step 7: 커밋** — `git add supabase/migrations/20261222000003_0018_book_push_kinds.sql apps/web/src/domain/scenarios/incoming-cases.json scripts/gen-pgtap-incoming.mjs supabase/tests/scenarios/incoming.test.sql apps/web/src/domain/home.test.ts package.json` → `feat(db): 받을 책 수 함수 incoming_count와 책 알림 종류 추가 (앱과 같은 사례 표로 검사)`

---

### Task 2: 알림 문구·조사·이동 주소 (함수 공통 코드)

**Files:**
- Create: `supabase/functions/_shared/particle.ts`, `supabase/functions/_shared/particle.test.ts`
- Modify: `supabase/functions/_shared/push-i18n.ts`, `push-i18n.test.ts`
- Modify: `supabase/functions/_shared/outbox.ts`, `outbox.test.ts`

**Interfaces:**
- Produces: `particle(word: string, kind: '이' | '을' | '로'): string` — 조사만 돌려준다. `''`이면 `''`.
- Produces: `PushKind`에 7개 책 종류 추가. `OutboxKind = 'member_waiting' | 'member_approved' | BookPushKind`, `BookPushKind`는 7개 문자열 유니온 (export).
- Produces: `pushText(kind, locale, params)` — 자리표시 `{k}`는 값, `{k:이|을|로}`는 `particle(params[k], …)`. **ko에서만** 조사 자리표시를 쓴다. 값이 없는 `{k}`는 지금처럼 그대로 둔다.
- Produces: `outboxUrl(kind: OutboxKind, params: Record<string, string> = {}): string` — `member_waiting` → `/admin`; `book_received`·`book_registered`이고 `params.book_id`가 `/^\d+$/` → `/books/{book_id}`; 그 밖 → `/`.

- [ ] **Step 1: 실패하는 테스트 (`particle.test.ts`)**

```ts
Deno.test('particle 이/가', () => {
  assertEquals(particle('모모', '이'), '가'); assertEquals(particle('밤톨', '이'), '이')
})
Deno.test('particle 을/를', () => {
  assertEquals(particle('고래', '을'), '를'); assertEquals(particle('궤도', '을'), '를'); assertEquals(particle('주와 연', '을'), '을')
})
Deno.test('particle 로/으로 (ㄹ 받침은 로)', () => {
  assertEquals(particle('보리', '로'), '로'); assertEquals(particle('밤톨', '로'), '로'); assertEquals(particle('콩', '로'), '으로')
})
Deno.test('particle-non-hangul', () => {
  assertEquals(particle('Dune', '을'), '을(를)'); assertEquals(particle('1984', '이'), '이(가)'); assertEquals(particle('Dune', '로'), '(으)로')
  assertEquals(particle('', '이'), '')
})
```

- [ ] **Step 2: 실패하는 테스트 (`push-i18n.test.ts`, `outbox.test.ts`)**

```ts
Deno.test('pushText book kinds ko', () => {
  assertEquals(pushText('book_coming', 'ko', { from: '모모', title: '고래' }).body, '📥 모모가 『고래』를 보내 줄 거예요')
  assertEquals(pushText('book_requested', 'ko', { to: '밤톨', title: '주와 연' }).body, '📦 밤톨이 『주와 연』을 읽고 싶대요. 보내 주세요')
  assertEquals(pushText('book_received', 'ko', { to: '콩이', title: '궤도' }).body, '✅ 콩이가 『궤도』를 받았어요')
  assertEquals(pushText('book_receiver_changed', 'ko', { to: '밤톨', title: '고래' }).body, '📦 『고래』 받는 사람이 밤톨로 바뀌었어요')
  assertEquals(pushText('book_request_canceled', 'ko', { actor: '두부', title: '고래' }).body, '📦 두부가 『고래』 신청을 취소했어요. 보내지 않아도 돼요')
  assertEquals(pushText('book_reclaim', 'ko', { owner: '보리', title: '궤도' }).body, '🏠 보리가 『궤도』를 돌려받고 싶대요. 돌려주세요')
  assertEquals(pushText('book_registered', 'ko', { title: '주와 연' }).body, '📚 새 책 『주와 연』이 등록됐어요')
})
Deno.test('pushText book kinds en', () => {
  assertEquals(pushText('book_coming', 'en', { from: 'Momo', title: 'Whale' }).body, '📥 Momo will send you "Whale"')
  // 나머지 6개도 계획의 "문구" 표 en 열 그대로
})
Deno.test('pushText-fallback-particle', () => {
  assertEquals(pushText('book_registered', 'ko', { title: 'Dune' }).body, '📚 새 책 『Dune』이(가) 등록됐어요')
})
Deno.test('every kind has ko and en with same placeholders', () => { /* 모든 kind에 대해 {name} 집합이 ko/en 같음(조사 자리표시 제외) */ })

// outbox.test.ts
Deno.test('outboxUrl', () => {
  assertEquals(outboxUrl('member_waiting'), '/admin')
  assertEquals(outboxUrl('book_received', { book_id: '42' }), '/books/42')
  assertEquals(outboxUrl('book_registered', { book_id: '7' }), '/books/7')
  assertEquals(outboxUrl('book_coming', { book_id: '42' }), '/')
  assertEquals(outboxUrl('book_received', { book_id: '../x' }), '/')
  assertEquals(outboxUrl('book_received'), '/')
})
```
  실행: `npm run test:functions` → 새 테스트 FAIL.

- [ ] **Step 3: 구현** — `particle.ts`(한글 음절 범위 0xAC00–0xD7A3, 종성 = `(code - 0xAC00) % 28`, ㄹ 종성 = 8), `push-i18n.ts`에 계획의 "문구" 표 그대로 7개 추가하고 `fill`이 `{k:이|을|로}`를 처리, `outbox.ts`의 `OutboxKind`·`outboxUrl` 변경.

- [ ] **Step 4: 통과 확인** — `npm run test:functions && npm run check:functions` → 전부 pass, 0 errors.

- [ ] **Step 5: 커밋** — `feat(functions): 책 알림 문구 7종과 한국어 조사, 책 상세로 가는 주소`

---

### Task 3: `events` 트리거 — 책 알림 만들기 (마이그레이션 0019)

**Files:**
- Create: `supabase/migrations/20261222000004_0019_events_push.sql`
- Create: `supabase/tests/phase1_book_push.test.sql`
- Modify: `docs/db-schema.md` (트리거·알림 종류 절)

**Interfaces:**
- Consumes: Task 1의 `push_kind` 값 7개, 기존 `public._enqueue_push(uuid, push_kind, jsonb)`.
- Produces: `public._events_push() returns trigger` (`security definer`, `set search_path = ''`) + `create trigger events_push after insert on public.events for each row execute function public._events_push()`. `execute`는 `public, anon, authenticated`에서 revoke.

- [ ] **Step 1: 실패하는 pgTAP 작성 (`phase1_book_push.test.sql`)** — 가상 멤버(보리P 주인·관리자, 모모P, 두부P, 콩이P, 밤톨P는 pending) + 실제 RPC 호출로 상태를 만든다 (`phase1_shipping_holder_rls.test.sql`의 `pg_temp.act` 방식, 모르는 닉네임은 `null`이 아니라 **예외**). 각 RPC 호출 전 `delete from public.push_outbox`, 호출 후 `(recipient, kind)` 집합을 비교한다. 행 하나에 테스트 하나:
  - `finish-to-next`: 모모P 보유·두부P 대기 → 모모P `finish_reading` → `{(두부P, book_coming)}`; params `from='모모P'`, `title`, `book_id`가 책 id 문자열.
  - `finish-no-next`: 대기자 없음 → `finish_reading` → 0건 (HOLD 포함).
  - `request-immediate`: 보관 중(HOLDING) 책에 두부P `request_book` → `{(보유자, book_requested)}`.
  - `request-queue`: 읽는 중인 책에 신청 → 0건.
  - `request-owner-self-start` (T8b): 주인이 집에 있는 자기 책 읽기 시작 → 0건.
  - `receive`: 두부P `mark_received` → `{(모모P, book_received)}`.
  - `cancel-pass-to-with-next`: 받을 차례 두부P 취소, 대기 콩이P 있음 → `{(모모P, book_receiver_changed), (콩이P, book_coming)}`.
  - `cancel-pass-to-no-next`: 받을 차례 두부P 취소, 대기 없음 → `{(모모P, book_request_canceled)}`; params `actor='두부P'`.
  - `queue-cancel-silent`: 대기열 뒤의 콩이P 취소 → 0건.
  - `separate-read-by-pass-to`: 받을 차례 두부P `mark_read_separately` → `CANCEL` 줄대로 (`book_receiver_changed`/`book_request_canceled`), `SEPARATE_READ` 자체로는 추가 알림 없음.
  - `reclaim`: 보리P(주인)가 모모P 보관 중 책 `reclaim_book` → `{(모모P, book_reclaim)}`.
  - `register`: 보리P `register_book` → 모모P·두부P·콩이P 각 `book_registered`, 보리P 없음.
  - `register-skips-pending`: 위에서 밤톨P(pending) 0건.
  - `actor-never-notified`: 위 모든 경우 발신함에 `recipient_id = actor_id` 행 없음 (각 사례 안에서 함께 검사해도 됨).
  - `push-error-keeps-rpc`: 트랜잭션 안에서 `alter table public.push_outbox add constraint t_block check (false) not valid` 후 `finish_reading` → `lives_ok`, 책 상태가 바뀜, 발신함 0건. (그 뒤 제약 drop)
  - `archive-edit-silent`: `archive_book`·`update_book_info` → 0건.
  실행: `supabase test db` → 이 파일 FAIL.

- [ ] **Step 2: 마이그레이션 0019 구현** — `_events_push`는 계획의 "알림 종류" 표를 그대로 옮긴다. 순서: `new.book_id`로 책 제목·주인, 이름은 `members.display_name`. 받는 사람 후보를 모은 뒤 (본인 제외, `status = 'active'`만, 중복 제거) 각각 `_enqueue_push`. 전체 본문을 `begin … exception when others then raise warning 'events push failed for event % (%)', new.id, sqlstate; end;`로 감싸고 `return null`. params는 `jsonb_build_object(..., 'book_id', new.book_id::text)`.

- [ ] **Step 3: 통과 확인** — `supabase db reset && supabase test db` → 전부 PASS (기존 테스트 포함 — 트리거 때문에 기존 테스트가 깨지면 그 테스트의 발신함 개수 가정을 확인하고 보고서에 적는다).

- [ ] **Step 4: 문서** — `docs/db-schema.md`에 트리거 이름·알림 종류 표(이 계획의 표)·"오류가 나도 RPC는 성공" 한 줄.

- [ ] **Step 5: 커밋** — `feat(db): events 트리거로 책 알림 만들기 (RPC는 그대로, 실패해도 버튼은 성공)`

---

### Task 4: `send-push` — 받을 책 수 배지와 책 알림 주소

**Files:**
- Modify: `supabase/functions/_shared/outbox.ts`, `outbox.test.ts`
- Modify: `supabase/functions/send-push/index.ts`

**Interfaces:**
- Consumes: Task 1 `incoming_count`, Task 2 `outboxUrl(kind, params)`.
- Produces: `badgeField(count: number | null): { badge?: number }` in `_shared/outbox.ts` — 0 이상 정수면 `{ badge: count }`, 그 밖(`null`·음수·소수)이면 `{}`.

- [ ] **Step 1: 실패하는 테스트 (`outbox.test.ts`)**

```ts
Deno.test('badgeField', () => {
  assertEquals(badgeField(2), { badge: 2 })
  assertEquals(badgeField(0), { badge: 0 })
})
Deno.test('badgeField-null', () => {
  assertEquals(badgeField(null), {})
  assertEquals(badgeField(-1), {})
  assertEquals(badgeField(1.5), {})
})
```
  `npm run test:functions` → FAIL.

- [ ] **Step 2: 구현** — `badgeField` 추가. `index.ts`:
  - 발신함 경로: `badge: 1` 대신 `...badgeField(await countIncoming(admin, row.recipient_id))`, 주소는 `outboxUrl(kind, stringParams(row.params))`.
  - 시험 알림 경로(`/check?from=push`): 같은 방식으로 부른 사람의 받을 책 수.
  - `countIncoming(admin, memberId): Promise<number | null>`은 index.ts 안 지역 함수: `admin.rpc('incoming_count', { p_member: memberId })`, 오류면 `console.warn('badge count failed', error.code)` 후 `null`.

- [ ] **Step 3: 확인** — `npm run test:functions && npm run check:functions` → pass, 0 errors.
- [ ] **Step 4: 로컬 실제 발송 확인** — `supabase functions serve send-push --env-file supabase/functions/.env.local` 상태에서 로컬 DB로 `finish_reading`을 한 번 부르고(대기자 있는 책), `select kind, status, last_error from public.push_outbox order by id desc limit 3`가 `book_coming`·`skipped`(구독 없음) 또는 `sent`이고 `last_error`가 비어 있는지 본다. 결과를 보고서에 붙인다.
- [ ] **Step 5: 커밋** — `feat(send-push): 알림 배지를 받을 책 수로, 책 알림은 책 상세로 이동`

---

### Task 5: 문서 — 실기기 K 표·배포 절차·전체 검증

**Files:**
- Modify: `docs/phase0-checklist.md` (J 표 뒤에 K 표)
- Create: `docs/deploy/2026-12-22-phase1-3c2.md`

- [ ] **Step 1: K 표** — 기존 J 표와 같은 형식, 결과 칸은 비움:
  - K1 다 읽었어요 → 받을 사람 폰에 "📥 …보내 줄 거예요" 알림, 아이콘 숫자 1, 누르면 홈
  - K2 받았어요 → 보낸 사람 폰에 "✅ …받았어요", 누르면 그 책 상세
  - K3 새 책 등록 → 다른 폰 모두 "📚 새 책…", 등록한 폰은 알림 없음
  - K4 영어 폰 → 영어 문구
  - K5 받을 차례인 사람이 신청 취소 → 보유자 폰에 바뀜/취소 알림
- [ ] **Step 2: 배포 문서** — 순서와 이유:
  0. 로컬 전체 검사 통과 확인.
  1. **함수 먼저:** `supabase functions deploy send-push --yes` — 새 함수는 기존 알림 종류도 처리하고, DB에 `incoming_count`가 아직 없으면 배지 없이 보낸다. (DB를 먼저 올리면 옛 함수가 새 알림 종류를 몰라 실패로 끝남)
  2. **DB:** `supabase db push --remote --dry-run`으로 0018·0019 두 개만인지 확인 → `supabase db push --remote --yes`. 확인: `select tgname from pg_trigger where tgname = 'events_push'`.
  3. **merge:** 웹 변경은 테스트뿐이지만 main과 운영을 맞추려고 마지막에.
  4. 실기기 K1~K5.
  - 되돌리기: `drop trigger events_push on public.events;` (알림만 멈추고 책 버튼은 그대로) + `supabase migration repair --status reverted 20261222000004 --remote`. enum 값은 되돌리지 않는다(남아 있어도 무해). 함수는 이전 커밋으로 다시 배포.
- [ ] **Step 3: 전체 검증** — 루트에서 `supabase db reset && supabase test db`, `npm run gen:pgtap && git status --porcelain supabase/tests/scenarios`(출력 없음), `npm run test:functions && npm run check:functions`, `cd apps/web && npm test && npm run typecheck && npm run lint && npm run build`, `grep -rlE "DATA4LIBRARY|NL_KEY|authKey|cert_key|VAPID_PRIVATE" apps/web/dist | wc -l` → 0. 각 명령의 요약 줄과 `echo $?`를 보고서에 붙인다.
- [ ] **Step 4: 커밋** — `docs: 1단계-3c-2 실기기 K 표·배포 절차 (함수 먼저, DB 나중)`
