# 1단계-1 책 규칙 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 책 상태 전이 규칙을 Postgres(테이블·RLS·RPC)와 TypeScript 순수 함수 양쪽에 만들고, 시나리오 JSON 하나로 두 쪽을 함께 검사한다.

**Architecture:** 시나리오 파일 `apps/web/src/domain/scenarios/book-transitions.json`이 규칙의 단일 원본이다. vitest는 이 파일을 직접 읽어 `nextState`를 검사하고, `scripts/gen-pgtap-scenarios.mjs`가 같은 파일로 pgTAP SQL을 만들어 RPC를 검사한다. 화면은 만들지 않는다.

**Tech Stack:** Supabase Postgres 17 + pgTAP (CLI 3.6.0), TypeScript strict + vitest, Node(ESM) 생성 스크립트.

**Spec:** `docs/superpowers/specs/2026-12-17-phase1-book-rules-design.md` (Lois 승인 2026-12-18). 표·제약조건 원문은 `docs/db-schema.md` 3~8장.

## Global Constraints
- 상태 변경은 전부 RPC(`security definer`, `set search_path = ''`, 스키마 이름을 모두 적음). 클라이언트는 `books/requests/reads/events`를 직접 INSERT/UPDATE/DELETE 못 함.
- 모든 RPC: 책 행 `select ... for update` 잠금 → 권한 → 상태 검증 → 변경 → `events` 기록, 한 트랜잭션. 여러 권이면 id 오름차순으로 잠금.
- 실패는 `raise exception using errcode = 'P0001', message = '<i18n 키>'`. 키는 `error.` 로 시작하고 `apps/web/src/i18n/ko.ts`·`en.ts` 둘 다에 문구가 있어야 함. 문구에 개발 용어 금지(CLAUDE.md 제품 원칙 1).
- 시각은 `timestamptz`(UTC) 저장, 날짜 해석은 Asia/Seoul. 완독일: 오늘이면 `now()`, 지난 날짜면 그날 12:00 Asia/Seoul, 미래면 `error.futureDate`.
- `events`는 append only. 1단계부터 `payload`에 바뀌기 전 `books` 행(`book`)과 지운 `requests` 행(`removed_requests`)을 jsonb로 넣는다.
- RLS: 7장 그대로. 원격은 자동 권한 부여가 꺼져 있으므로 `authenticated`·`service_role` 권한을 마이그레이션에서 명시. `anon`에는 아무것도 주지 않음.
- 마이그레이션 파일명은 `202612180000NN_00NN_<이름>.sql` (기존 0001~0004 뒤).
- TypeScript `any` 금지. DB 타입은 `supabase gen types typescript --local > apps/web/src/lib/database.types.ts`로 다시 생성해서 씀.
- 시드·테스트에는 가상 닉네임만: 보리·모모·두부·콩이·밤톨. 실제 이름 금지.
- 비목표(이 계획에서 만들지 않음): 화면, `approve_member`, 알림 발송, Realtime, 결산 뷰, `enrich-book`, `mark_sent`·`force_transfer`·`reorder_queue`·`undo_event`, 배송 주소.

## Review Focus
1. **같은 사람이 대기열과 pass_to에 동시에 있을 때** — pass_to는 `requests` 행을 받을 때까지 유지하므로, 대기 순번·`nextReceiver`·T14 재계산에서 pass_to 본인을 두 번 세거나 다시 뽑으면 안 됨. (Task 3·5 시나리오 `T14-skip-self`)
2. **여러 권 받기 중 한 권 실패** — `mark_received([a,b])`에서 b가 남의 책이면 a도 바뀌지 않아야 함. (Task 6 pgTAP)
3. **pending·removed 멤버의 RPC 호출** — 모든 RPC가 `error.notActiveMember`로 거부. (Task 5·6 시나리오, 행동마다 1개)
4. **주인이 안 읽은 책(LEND_FIRST)의 귀환** — 돌아오면 AT_HOME이 아니라 READING, 주인은 그 뒤 완독자로 기록. (Task 3 시나리오 `T12-owner-unread`, `T6-then-T12`)
5. **같은 ISBN이 null인 책** — ISBN 없는 책끼리는 같은 책으로 보지 않음. (Task 3 시나리오 `isbn-null-not-same`)

---

## 시나리오 JSON 형식 (Task 3에서 만들고 Task 5·6·8이 소비)

```jsonc
{
  "members": { "active": ["보리","모모","두부","콩이"], "pending": ["밤톨"] },
  "scenarios": [
    {
      "id": "T3-queue",                 // 고유. 규칙 번호로 시작 (T1…T19, T2b, T8b, deny-…)
      "given": {
        "book":   { "status": "READING", "owner": "보리", "holder": "모모", "passTo": null, "isbn": "A" } , // 등록 시나리오는 null
        "queue":  ["두부","콩이"],        // requests 순서 그대로 (pass_to 포함), priority 0, requested_at 오름차순
        "readers": { "보리": "CIRCULATION" },
        "otherBooks": [ { "key": "B", "book": {…}, "queue": [], "readers": {} } ]   // 같은 ISBN 검사용, 선택
      },
      "actor": "모모",
      "action": { "type": "finish", "finishedOn": "2026-11-10" },
      "expect": {
        "book":    { "status": "READY_TO_PASS", "holder": "모모", "passTo": "두부" },
        "queue":   ["두부","콩이"],
        "readers": { "보리": "CIRCULATION", "모모": "CIRCULATION" },
        "events":  ["FINISH"]
      }
      // 실패 시나리오는 "expect": { "error": "error.notHolder" } 만. 상태는 그대로여야 함.
    }
  ]
}
```
- `isbn`은 시나리오 안의 기호("A","B", null). 생성기는 시나리오 id를 붙여 실제 ISBN 문자열로 바꿔 시나리오끼리 겹치지 않게 한다.
- action `type`: `register`(+`owner`,`mode`,`isbn`,`title`), `request`, `cancel`, `finish`(+`finishedOn?`), `reclaim`, `receive`(+`books`: `["self","B"]` 처럼 책 키 목록), `separate`(+`finishedOn?`), `updateFinished`(+`finishedOn`), `archive`.
- 날짜는 `2026-11-30` 이하 과거 날짜 또는 미래 검사용 `2999-01-01`만 쓴다 (실제 오늘과 무관하게 결정적).

---

### Task 1: 책 스키마 (타입·테이블·인덱스·KDC 분류표)

**Files:**
- Create: `supabase/migrations/20261218000001_0005_books_schema.sql`
- Create: `supabase/tests/phase1_books_schema.test.sql`
- Modify: `apps/web/src/lib/database.types.ts` (재생성)

**Interfaces:**
- Produces: 타입 `book_status`, `read_via`, `register_mode`('READ_NOW','ALREADY_READ','LEND_FIRST'); 테이블 `books`, `requests`, `reads`(**`started_at` 없음**), `events`, `book_genres`, `book_keywords`, `kdc_classes(code text pk, name_ko text, name_en text)` — 컬럼·제약은 `docs/db-schema.md` 3장 그대로. 인덱스 3장 + `requests_queue_idx on requests (book_id, priority, requested_at)`.

- [ ] **Step 1: 실패하는 pgTAP 작성** — `has_table` 7개, `hasnt_column('public','reads','started_at')`, `col_is_pk('kdc_classes','code')`, `is((select count(*) from kdc_classes where length(code)=1), 10::bigint)`, `is((select count(*) from kdc_classes where length(code)=2), 100::bigint)`, 제약 위반 3개를 `throws_ok(…, '23514')`로: RETURNING인데 pass_to≠owner, AT_HOME인데 holder≠owner, READING인데 pass_to 있음.
- [ ] **Step 2:** `supabase db reset && supabase test db` → 새 테스트 FAIL 확인.
- [ ] **Step 3: 마이그레이션 작성.** KDC 류 10개·강 100개 시드 포함(코드 `0`~`9`, `00`~`99`, 공식 KDC 6판 이름, 영문은 빌더 번역).
- [ ] **Step 4:** `supabase db reset && supabase test db` → 전부 PASS. 타입 재생성 후 `npm run typecheck` PASS.
- [ ] **Step 5: 커밋** `feat(db): 책 스키마와 KDC 분류표 (started_at 없음, 등록 3방식 타입)`

### Task 2: RLS와 권한

**Files:**
- Create: `supabase/migrations/20261218000002_0006_books_rls.sql`
- Create: `supabase/tests/phase1_books_rls.test.sql`

**Interfaces:**
- Consumes: Task 1 테이블, 0001의 `is_active_member()`·`is_admin()`.
- Produces: 7장 표대로의 정책. `authenticated`는 `books/requests/reads/events/book_genres/book_keywords` SELECT만(active일 때), `kdc_classes` SELECT(로그인이면). `service_role`에 `book_genres/book_keywords` insert/update/delete와 `books` select·update(`kdc_code, metadata_*, enriched_at`). `anon` 없음.

- [ ] **Step 1: 실패하는 pgTAP 작성** (postgres로 책 1권·requests·reads·events 넣은 뒤 역할 전환):
  - pending 사용자: `books`·`requests`·`reads`·`events` 각각 0행.
  - active 사용자: `books` 1행.
  - active 사용자 `insert into books …`, `update books set title='x'`, `delete from requests`, `insert into events …` 모두 `throws_ok(…,'42501')`.
  - `anon`: `select from kdc_classes` → `42501`.
- [ ] **Step 2:** 테스트 FAIL 확인.
- [ ] **Step 3:** 마이그레이션 작성 (`enable row level security`, 정책, `revoke all … from anon, authenticated` 뒤 필요한 grant).
- [ ] **Step 4:** `supabase db reset && supabase test db` PASS (0단계 테스트 포함).
- [ ] **Step 5: 커밋** `feat(db): 책 테이블 RLS — 승인된 멤버만 읽기, 쓰기는 RPC로만`

### Task 3: 도메인 타입·대기열·nextState와 시나리오 표

**Files:**
- Create: `apps/web/src/domain/types.ts`, `apps/web/src/domain/queue.ts`, `apps/web/src/domain/transition.ts`
- Create: `apps/web/src/domain/scenarios/book-transitions.json`
- Create: `apps/web/src/domain/queue.test.ts`, `apps/web/src/domain/transition.test.ts`
- Modify: `apps/web/src/i18n/ko.ts`, `apps/web/src/i18n/en.ts` (실패 키)

**Interfaces:**
- Consumes: `Database['public']['Enums']['book_status' | 'read_via' | 'register_mode']` from `apps/web/src/lib/database.types.ts`.
- Produces (`types.ts`):
  - `type MemberId = string`, `type BookStatus`, `type ReadVia`, `type RegisterMode` (DB enum 재사용)
  - `type BookCore = { status: BookStatus; owner: MemberId; holder: MemberId; passTo: MemberId | null; isbn: string | null }`
  - `type BookState = { book: BookCore; queue: MemberId[]; readers: Record<MemberId, ReadVia>; otherBooks: BookState[] }`
  - `type Ctx = { today: string /* YYYY-MM-DD Asia/Seoul */; isActive: (m: MemberId) => boolean }`
  - `type Action` = 시나리오 action과 같은 판별 유니온 (`receive`는 이 함수에서 한 권만: `{type:'receive'}`)
  - `type FailKey` = 아래 실패 키 문자열 유니온 (각각 `MessageKey`이기도 함)
  - `type EventType = 'REGISTER'|'REQUEST'|'CANCEL'|'FINISH'|'HOLD'|'RECLAIM'|'RECEIVE'|'SEPARATE_READ'|'EDIT'|'ARCHIVE'`
  - `type Outcome = { ok: true; state: BookState; events: EventType[] } | { ok: false; error: FailKey }`
- Produces: `nextReceiver(state: BookState): MemberId | null` (queue에서 pass_to와 보유자를 뺀 첫 사람), `nextState(state: BookState | null, actor: MemberId, action: Action, ctx: Ctx): Outcome`.
- 실패 키 (최소): `error.notActiveMember`, `error.notFound`, `error.notHolder`, `error.notReceiver`, `error.notOwner`, `error.notQueued`, `error.alreadyRead`, `error.alreadyQueued`, `error.isHolder`, `error.sameIsbnBusy`, `error.archived`, `error.badState`, `error.futureDate`, `error.ownerNotActive`, `error.notReader`. 시나리오를 쓰며 필요하면 추가 (ko/en 둘 다).

- [ ] **Step 1: 시나리오 JSON 작성.** 스펙 5장·5.1절과 `docs/db-schema.md` 4장 기준. 최소 포함:
  - 전이 행마다 1개 이상: T1, T2, **T2b**, T3, T4, T5, T6, T7, T8, **T8b**, T9, T10, T12(주인 이미 읽음 → AT_HOME), **T12-owner-unread**(→ READING), T13, T14, **T14-skip-self**, T15, T16, T17, T18(일반), **T18-as-passTo**(T14~16 재계산), T19, **T6-then-T12** (reclaim 뒤 받기까지 2단계는 각각 별도 시나리오로)
  - 거부 1개씩: 신청(이미 읽음 / 보유자 / 이미 대기 / 이미 pass_to / ARCHIVED / 같은 ISBN 다른 책 읽음 / 보유 / 대기 / pass_to), **`isbn-null-not-same`**(성공), 보유자 아닌 finish, pass_to 아닌 receive, 주인 아닌 reclaim, HOLDING 아닌 reclaim, 보유자의 separate(`error.isHolder`), 미래 완독일, 남의 `updateFinished`(`error.notReader`), 주인 아닌 archive, 주인이 안 갖고 있을 때 archive, pending(밤톨) actor — **행동 9종마다** `error.notActiveMember`.
- [ ] **Step 2: 실패하는 테스트 작성.** `transition.test.ts`: JSON을 import해 `it.each(scenarios)`로 `nextState` 결과의 `book`·`queue`·`readers`·`events` 또는 `error`를 `expect`와 비교 (`ctx.today = '2026-12-18'`, `isActive` = members.active 포함 여부). 추가 테스트: 시나리오 id가 고유, 위 필수 id 목록이 모두 존재. `queue.test.ts`: pass_to가 queue 맨 앞이어도 건너뜀, 보유자 건너뜀, 빈 대기열 → null. i18n: 모든 `FailKey`가 ko·en에 있음.
- [ ] **Step 3:** `cd apps/web && npx vitest run src/domain` → FAIL.
- [ ] **Step 4: 구현.** `transition.ts`는 행동별 작은 함수로 나눔. 날짜 비교는 문자열 `YYYY-MM-DD`(시각 API 호출 없음). 이벤트: T5는 `['FINISH','HOLD']`, T18-as-passTo는 `['CANCEL','SEPARATE_READ']`.
- [ ] **Step 5:** `npx vitest run`, `npm run typecheck`, `npm run lint` PASS.
- [ ] **Step 6: 커밋** `feat(domain): 책 상태 전이 순수 함수와 공유 시나리오 표`

### Task 4: 버튼 매트릭스 `availableActions`

**Files:**
- Create: `apps/web/src/domain/actions.ts`, `apps/web/src/domain/actions.test.ts`

**Interfaces:**
- Consumes: Task 3 `BookState`, `nextReceiver`.
- Produces: `type UiAction = 'finish'|'receive'|'reclaim'|'cancel'|'request'|'separate'|'edit'|'archive'`; `type ActionsView = { primary: UiAction[]; more: UiAction[]; note: 'readDone' | 'toSend' | 'holding' | 'toReturn' | null }`; `availableActions(state: BookState, me: MemberId): ActionsView`.

- [ ] **Step 1: 실패하는 표 테스트 작성** — `docs/db-schema.md` 5장의 모든 칸 + 스펙 결정: LEND_FIRST로 AT_HOME인 책의 주인 → primary `['request']`(T8b); 이미 읽은 멤버 → primary `[]`, note `'readDone'`; 보유자 READY_TO_PASS → note `'toSend'`; HOLDING 보유자 → `'holding'`; 주인(비보유) HOLDING → primary `['reclaim']`; 주인 more에 `'edit'`, 주인이 갖고 있을 때만 more에 `'archive'`; 대기 중(pass_to 아님) READING → primary `['cancel']`. 추가: `availableActions`가 내놓은 primary 행동을 `nextState`에 넣으면 실패하지 않는다(시나리오 JSON의 given 전체에 대해 각 멤버로 반복; `edit`은 제외).
- [ ] **Step 2:** FAIL 확인.
- [ ] **Step 3:** 구현.
- [ ] **Step 4:** vitest·typecheck·lint PASS.
- [ ] **Step 5: 커밋** `feat(domain): 버튼 매트릭스 availableActions`

### Task 5: pgTAP 생성기와 RPC ① (등록·신청·취소·다 읽음·돌려받기)

**Files:**
- Create: `scripts/gen-pgtap-scenarios.mjs`, `scripts/gen-pgtap-scenarios.test.mjs`
- Create: `supabase/migrations/20261218000003_0007_rpc_flow.sql`
- Create (생성물): `supabase/tests/scenarios/<action>.test.sql` (행동마다 한 파일)
- Modify: 루트 `package.json` scripts: `"gen:pgtap": "node scripts/gen-pgtap-scenarios.mjs"`, `"test:scripts": "node --test scripts/"`

**Interfaces:**
- Consumes: 시나리오 JSON 형식(위), Task 1·2 스키마.
- Produces RPC (전부 `returns`는 아래대로, `authenticated`에만 execute):
  - `register_book(p_isbn text, p_title text, p_author text, p_publisher text, p_cover_url text, p_owner_id uuid, p_mode public.register_mode) returns bigint`
  - `request_book(p_book_id bigint) returns void`
  - `cancel_request(p_book_id bigint) returns void`
  - `finish_reading(p_book_id bigint, p_finished_on date default null) returns void`
  - `reclaim_book(p_book_id bigint) returns void`
- Produces 생성기 CLI: `node scripts/gen-pgtap-scenarios.mjs [--actions register,request,…]` → 고른 행동의 파일만 다시 씀. 출력은 결정적(같은 입력 → 같은 바이트).
- 생성 SQL 규칙: 파일마다 `begin; select plan(n); … select * from finish(); rollback;`. 멤버 uuid는 `00000000-0000-0000-0000-00000000b00N`(보리=1…밤톨=5) 고정, auth.users에 넣으면 트리거가 members를 만들고 active/pending을 맞춤. 시나리오마다 postgres 권한으로 책·requests(requested_at = 기준시각 + 순번 초)·reads를 넣고, `set local role authenticated` + `request.jwt.claims`로 actor 전환 → RPC 호출 → `reset role` 후 `is()`로 status·holder·pass_to·queue(`array_agg` 순서)·readers·events 타입 배열 비교. 실패 시나리오는 `throws_ok(sql, 'P0001', '<키>')` + 상태가 그대로인지 `is()`.

- [ ] **Step 1: 생성기 테스트 작성** (`node:test`): 시나리오 2개짜리 작은 JSON으로 (a) 출력에 `plan(` 개수와 시나리오 id 주석이 들어감, (b) 두 번 돌려도 바이트가 같음, (c) `--actions request`면 request 파일만 씀.
- [ ] **Step 2:** `npm run test:scripts` FAIL → 생성기 구현 → PASS.
- [ ] **Step 3:** `npm run gen:pgtap -- --actions register,request,cancel,finish,reclaim` → `supabase db reset && supabase test db` 에서 새 파일 FAIL(함수 없음) 확인.
- [ ] **Step 4: RPC 5개 구현.** 공통 헬퍼(같은 마이그레이션 안, `revoke execute … from public, anon, authenticated`): `_require_active()`, `_lock_book(p_book_id) returns public.books`, `_log_event(book_id, type, from_id, to_id, payload jsonb)`, `_finished_at(p_on date) returns timestamptz`(오늘→now(), 과거→12:00 Asia/Seoul, 미래→`error.futureDate`), `_next_receiver(book_id, exclude uuid[]) returns uuid`.
- [ ] **Step 5:** `supabase db reset && supabase test db` 전부 PASS. 시나리오 하나라도 TS와 DB가 다르면 JSON을 고치지 말고 스펙 기준으로 틀린 쪽을 고친다.
- [ ] **Step 6: 커밋** `feat(db): 등록·신청·취소·다 읽음·돌려받기 RPC와 시나리오 pgTAP 생성기`

### Task 6: RPC ② (받음·따로 읽음·완독일 수정·모임에서 빼기)

**Files:**
- Create: `supabase/migrations/20261218000004_0008_rpc_receive.sql`
- Create (생성물): 나머지 `supabase/tests/scenarios/*.test.sql`
- Create: `supabase/tests/phase1_rpc_extra.test.sql`

**Interfaces:**
- Consumes: Task 5 헬퍼와 생성기.
- Produces:
  - `mark_received(p_book_ids bigint[]) returns void` (id 오름차순 잠금, 하나라도 실패 시 예외로 전체 롤백)
  - `mark_read_separately(p_book_id bigint, p_finished_on date default null) returns void`
  - `update_finished_at(p_book_id bigint, p_finished_on date) returns void` (본인 reads만, `finished_at_edited = true`, 이벤트 EDIT)
  - `archive_book(p_book_id bigint) returns void` (주인이 보유 중일 때만, 해당 책 requests 삭제)

- [ ] **Step 1:** `npm run gen:pgtap` (전체) → 새 파일 FAIL 확인.
- [ ] **Step 2: 추가 pgTAP 작성** (`phase1_rpc_extra`): `mark_received`에 [내 책, 남의 책] → 예외, 내 책 상태 그대로; `events.payload->'book'->>'status'`가 바뀌기 전 상태; 같은 날짜 두 번 `update_finished_at` 해도 행 1개; `anon`이 RPC 9개 각각 execute → `42501`.
- [ ] **Step 3:** RPC 4개 구현.
- [ ] **Step 4:** `supabase db reset && supabase test db` 전부 PASS.
- [ ] **Step 5: 커밋** `feat(db): 받음·따로 읽음·완독일 수정·모임에서 빼기 RPC`

### Task 7: 현황 뷰와 읽기 시작일

**Files:**
- Create: `supabase/migrations/20261218000005_0009_views.sql`
- Create: `supabase/tests/phase1_views.test.sql`
- Modify: `apps/web/src/lib/database.types.ts` (재생성)

**Interfaces:**
- Produces: 뷰 `member_book_status(book_id, member_id, relation text, is_owner boolean, is_read boolean, queue_position int, finished_at timestamptz)` `with (security_invoker = true)` — 기획안 8장 정의 + HOLDING 보유자 → `'HOLDING'`, queue_position은 pass_to를 뺀 순번. 함수 `read_started_at(p_book_id bigint, p_member_id uuid) returns timestamptz` (stable, invoker): 마지막 RECEIVE(to_id=본인) / T8b REQUEST(actor=본인, 상태가 READING이 된 것) / REGISTER(READ_NOW, actor 주인) 중 가장 늦은 것, 없거나 SEPARATE면 null.

- [ ] **Step 1: 실패하는 pgTAP** — RPC로 흐름을 돌린 뒤(등록 → 신청 → 다 읽음 → 받음): relation 값이 `TO_SEND`/`TO_RECEIVE`/`READING`/`READ`/`WAITING`/`HOLDING`/`SHELVED` 각각 1번 이상 맞게 나옴, pending은 0행, `read_started_at`이 RECEIVE 시각과 같음, SEPARATE는 null.
- [ ] **Step 2:** FAIL → 구현 → `supabase db reset && supabase test db` PASS. 타입 재생성, `npm run typecheck` PASS.
- [ ] **Step 3: 커밋** `feat(db): 현황 뷰 member_book_status와 읽기 시작일 계산`

### Task 8: 생성물 최신 검사(CI)와 문서 정리

**Files:**
- Modify: `.github/workflows/ci.yml` (check 작업에 `npm run test:scripts`, 그리고 `npm run gen:pgtap && git diff --exit-code supabase/tests/scenarios`)
- Modify: `docs/db-schema.md` (3장 `reads.started_at` 삭제·`register_mode` 추가, 4장 T2b·T8b·T12 보정·5.1 규칙, 5장 LEND_FIRST 주인 칸, 6장 RPC 시그니처 갱신, `[제안]` 중 Lois가 정한 4개 표시 정리)
- Modify: `CLAUDE.md` "미확정" 목록에서 정해진 3개(주인 대기열, started_at, 같은 ISBN) 제거 → "확정 결정"에 한 줄씩

- [ ] **Step 1:** 시나리오 JSON의 아무 값 하나를 바꾸고 `npm run gen:pgtap && git diff --exit-code supabase/tests/scenarios` 가 실패(exit 1)하는지 확인 후 되돌림.
- [ ] **Step 2:** CI 수정, 문서 수정.
- [ ] **Step 3: 전체 확인** — `npm test`, `npm run typecheck`, `npm run lint`, `npm run test:scripts`, `supabase db reset && supabase test db` 모두 PASS. 시나리오 수 ≥ (전이 행 + 거부 조건) 확인.
- [ ] **Step 4: 커밋** `ci: 시나리오 pgTAP 생성물 최신 검사 / docs: 책 규칙 결정 반영`
