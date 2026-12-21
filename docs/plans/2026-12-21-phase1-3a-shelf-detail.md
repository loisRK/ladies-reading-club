# 1단계-3a 책장·책 상세·버튼·실시간 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 친구가 책장에서 책을 둘러보고, 책 상세에서 상태·여정·완독자·기록을 보고, 자기에게 맞는 버튼으로 1단계 RPC를 부르며, 친구가 누른 변화가 새로고침 없이 바로 보인다.

**Architecture:** 앱은 `library` 쿼리 하나로 books·requests·reads·members를 통째로 받아 순수 함수 `buildLibrary`로 도메인 `BookState`를 만들고, 필터·상태 문구·여정·버튼(`availableActions`)을 전부 그 위에서 계산한다(설계 4장 A안). 상세의 기록만 `bookEvents(id)`로 따로 받는다. Realtime은 네 표를 한 채널로 구독해 이 두 쿼리를 무효화한다. DB는 새 RPC `update_book_info`와 Realtime 발행 추가만.

**Tech Stack:** Supabase Postgres 17 + pgTAP, React 19 + Vite + TS strict + Tailwind, `react-router` v7, `@tanstack/react-query` v5, vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-21-phase1-3a-shelf-detail-design.md` (Lois 승인 2026-12-21). 표·RPC·전이는 `docs/db-schema.md` 3·4·6·7장, 버튼은 `apps/web/src/domain/actions.ts`.

## Global Constraints
- 상태 변경은 RPC로만. 클라이언트는 `books/requests/reads/events`를 select만 한다.
- RPC: `security definer`, `set search_path = ''`, 이름은 모두 `public.`, 책 행 `public._lock_book` 잠금 → actor active → 책 존재 → 행동별 검사 → 변경 → `events`, 한 트랜잭션. 실패는 `raise exception using errcode = 'P0001', message = '<i18n 키>'`. 새 키 `error.badBookInfo`는 `domain/types.ts`의 `FAIL_KEYS`와 ko/en 사전에 함께.
- 원격은 자동 권한 부여가 꺼져 있다 → 새 함수는 `revoke all ... from public, anon` 후 `grant execute ... to authenticated`를 마이그레이션에 명시.
- 마이그레이션 파일명: `202612210000NN_00NN_<이름>.sql` (0014부터).
- 화면 문구는 전부 `src/i18n/{ko,en}.ts` 키, 둘 다 채움. "웹앱, PWA, 브라우저, 캐시, 권한, 서버, 에러 코드" 금지 (`i18n.test.ts`가 검사). RPC 오류 원문은 화면에 안 보임 → `RpcError.key`만.
- 색·간격은 `tokens.css` 변수(Tailwind 테마)만, 임의 hex 금지. 375px 기준, 터치 영역 `min-h-11` 이상. `components/ui.tsx`의 `Button`·`Section`·`Note`·`inputClass` 재사용. 모달·토스트 라이브러리 추가 금지 (확인 단계는 화면 안 2단계).
- TypeScript `any` 금지. DB 타입은 마이그레이션 뒤 `supabase gen types typescript --local > apps/web/src/lib/database.types.ts`.
- 날짜 표시·입력은 Asia/Seoul. 날짜 입력값은 `YYYY-MM-DD`.
- 시드·테스트엔 가상 닉네임만 (보리·모모·두부·콩이·밤톨). 시드 책은 설계 5.9 표의 7권(+ 한국이 싫어서 두 번째 권), 표지는 null.
- 비목표: 홈 할 일·책 알림·배지·배송 정보 표시(3c), 등록 화면(3b), 현황 탭(4번), [보냈어요]·강제 전달·순서 변경·되돌리기·완독일 고치기 화면(2단계).
- 원격 `db push`·배포는 **이 계획에서 하지 않는다** (Task 9에서 체크리스트만, merge 전 Lois 확인).

## Review Focus
1. **주인이 안 읽고 먼저 빌려준 책(LEND_FIRST)이 집에 있을 때** — 주인에게 보이는 `request` 버튼 문구는 "지금 읽을래요"이고 누르면 바로 READING(T8b). 그 뒤 주인이 다 읽으면 여정에 "보리(주인)"이 맨 앞과 읽은 자리에 각각 한 번. (Task 4 `journey` 케이스 `lend-first-owner-read-later`, Task 8 `owner-at-home-label`)
2. **버튼 연타** — [다 읽었어요] 확인을 빠르게 두 번 눌러도 RPC는 한 번. (Task 8 `double-tap-single-call`)
3. **보고 있던 책이 사라짐** — 상세를 보는 중 주인이 [모임에서 빼기] → Realtime으로 `library`가 갱신되면 "책을 찾을 수 없어요" + [책장으로], 화면이 깨지지 않음. (Task 7 `archived-while-open`)
4. **검색 입력의 공백·대소문자·영문 섞인 제목** — `"  zero "`가 `0 영 ZERO 零`을, `"한국"`이 `한국이 싫어서` 두 권을 찾음. (Task 4 `search-trim-case`)
5. **이름을 알 수 없는 멤버** — 주인·완독자가 removed 상태여도 `members`에서 이름을 찾고, 행이 없으면 `member.unknown`("알 수 없는 멤버") 문구, 화면이 비지 않음. (Task 3 `unknown-member-name`, Task 7 사용)

---

### Task 1: `update_book_info` RPC와 공유 검증 표

**Files:**
- Create: `apps/web/src/domain/scenarios/book-info-cases.json`, `apps/web/src/domain/bookInfo.ts`, `apps/web/src/domain/bookInfo.test.ts`, `scripts/gen-pgtap-book-info.mjs`, `supabase/migrations/20261221000001_0014_update_book_info.sql`, `supabase/tests/phase1_book_info.test.sql`
- Generated: `supabase/tests/scenarios/bookInfo.test.sql`
- Modify: `package.json` (`gen:pgtap`), `apps/web/src/domain/types.ts` (`FAIL_KEYS`), `apps/web/src/i18n/{ko,en}.ts`, `apps/web/src/lib/database.types.ts`

**Interfaces:**
- Produces: `type BookInfoInput = { title: string; author: string | null; publisher: string | null; coverUrl: string | null }`, `normalizeBookInfo(i: BookInfoInput): BookInfoInput` (앞뒤 공백 제거, 빈 author·publisher·coverUrl → null; 공백 문자 집합은 `shipping.ts`와 동일), `validateBookInfo(i: BookInfoInput): { ok: true } | { ok: false; field: keyof BookInfoInput }`.
- Produces: SQL `public.update_book_info(p_book_id bigint, p_title text, p_author text, p_publisher text, p_cover_url text) returns void`.

- [ ] **Step 1:** `book-info-cases.json` (형식은 `shipping-cases.json`과 같게 `{cases:[{id,input,ok,field?}]}`). 최소 케이스: `title-ok`, `title-empty-after-trim`(`"  "` → title), `title-200` ok, `title-201` → title, `author-100` ok, `author-101` → author, `publisher-101` → publisher, `cover-https` ok, `cover-http`(`http://...` → coverUrl), `cover-501` → coverUrl, `cover-empty` ok(null), `korean-title-200`(한글 200자 ok), `zero-title`(`0 영 ZERO 零` ok).
- [ ] **Step 2:** `bookInfo.test.ts` — JSON `it.each`로 `validateBookInfo(normalizeBookInfo(input))`의 `ok`/`field` 일치, 그리고 `normalizeBookInfo({title:' 고래 ', author:'', publisher:' 문학동네 ', coverUrl:''})` → `{title:'고래', author:null, publisher:'문학동네', coverUrl:null}`. `cd apps/web && npx vitest run src/domain/bookInfo.test.ts` → FAIL(모듈 없음).
- [ ] **Step 3:** `bookInfo.ts` 구현 → 같은 명령 PASS.
- [ ] **Step 4:** `gen-pgtap-book-info.mjs` — `gen-pgtap-shipping.mjs`와 같은 구조로 `supabase/tests/scenarios/bookInfo.test.sql` 생성. 가상 주인(보리 고정 uuid, active) + 책 1권(RPC `register_book`, 주인 jwt) 만들고, ok → `lives_ok(update_book_info(...))`, 실패 → `throws_ok(..., 'P0001', 'error.badBookInfo')`. 출력 결정적. `gen:pgtap`에 `&& node scripts/gen-pgtap-book-info.mjs` 추가.
- [ ] **Step 5:** `phase1_book_info.test.sql`: 주인 성공 → books 값 trim 반영 + `EDIT` 이벤트 1개, payload에 `book`(바뀌기 전 행) 키와 `changes.title.before/after` / 같은 값으로 다시 호출 → 이벤트 증가 0 / 주인 아님 → `error.notOwner` / ARCHIVED → `error.archived` / 없는 id → `error.notFound` / pending 멤버 → `error.notActiveMember` / `anon` 실행 거부(42501) / `isbn`·`kdc_code`는 안 바뀜.
- [ ] **Step 6:** `npm run gen:pgtap && supabase db reset && supabase test db` → 새 테스트 FAIL.
- [ ] **Step 7:** 마이그레이션 0014: 설계 5.7 순서·검증. payload는 `public._payload(v_book) || jsonb_build_object('changes', <바뀐 칸만 {before,after}>)`. 바뀐 칸 없으면 이벤트 없이 return. 권한 회수·부여.
- [ ] **Step 8:** `supabase db reset && supabase test db` → PASS. `FAIL_KEYS`·ko/en에 `error.badBookInfo` ("책 정보를 다시 확인해 주세요" / "Please check the book details"). 타입 재생성. `npm test && npm run typecheck` PASS.
- [ ] **Step 9:** Commit `feat(db): 주인이 책 정보를 고치는 update_book_info`.

### Task 2: 시드 책 7권

**Files:**
- Modify: `supabase/seed.sql` (pgTAP은 시드에 의존하지 않으므로 테스트 파일은 없음. 검증은 Step 2의 쿼리로)

**Interfaces:**
- Produces: 로컬 DB에 설계 5.9 표대로 책 8권(한국이 싫어서 2권). 뒤 Task의 화면 확인·실기기 확인이 이 데이터를 쓴다.

- [ ] **Step 1:** `seed.sql` 끝에 블록 추가. 멤버를 바꿀 때마다 `select set_config('request.jwt.claims', json_build_object('sub', '<uuid>', 'role','authenticated')::text, true); set local role authenticated;` (트랜잭션 안에서, 끝나면 `reset role`). RPC만 사용: `register_book`(설계 5.9의 제목·저자·출판사·ISBN, `p_cover_url` null) → `request_book` / `finish_reading` / `mark_received` / `mark_read_separately`로 각 상태 만들기. 상태 배정은 설계 표 그대로: 궤도 READING+대기 2, 고래 READY_TO_PASS, 지상에서 RETURNING, 주와 연 HOLDING, 괴물·용혜 AT_HOME(ALREADY_READ), 한국이 싫어서 #1 AT_HOME(LEND_FIRST)+따로 읽은 사람 1, 한국이 싫어서 #2 다른 주인 READING, 0 영 ZERO 零 READING(READ_NOW). 밤톨(pending)은 쓰지 않음.
- [ ] **Step 2:** `supabase db reset` 성공, 그리고
  `psql "$(supabase status -o env | grep DB_URL | cut -d= -f2- | tr -d '"')" -c "select title, status from public.books order by id"` → 8행, 상태가 표와 일치.
- [ ] **Step 3:** `supabase test db` 여전히 PASS (시드가 테스트에 영향 없음).
- [ ] **Step 4:** Commit `chore(seed): 시험용 책 7권(+같은 책 1권) — RPC로 상태 만들기`.

### Task 3: 데이터 층 — `library`·`bookEvents` 쿼리와 Realtime

**Files:**
- Create: `apps/web/src/domain/library.ts`, `apps/web/src/domain/library.test.ts`, `apps/web/src/lib/library.ts`, `apps/web/src/lib/library.test.ts`, `apps/web/src/lib/date.ts`, `apps/web/src/lib/date.test.ts`, `supabase/migrations/20261221000002_0015_realtime_books.sql`, `supabase/tests/phase1_realtime_books.test.sql`
- Modify: `apps/web/src/lib/queries.ts`, `apps/web/src/lib/realtime.ts`, `apps/web/src/lib/realtime.test.ts`, `apps/web/src/onboarding/EntryGate.tsx`, `apps/web/src/i18n/{ko,en}.ts`

**Interfaces:**
- Produces (domain/library.ts):
  - `type LibraryRows = { books: BookRow[]; requests: RequestRow[]; reads: ReadRow[]; members: { id: string; display_name: string }[] }` (Row 타입은 `database.types.ts`의 `Tables<...>['Row']`, books는 ARCHIVED 제외로 받음)
  - `type ReadInfo = { member: MemberId; via: ReadVia; finishedAt: string }`
  - `type LibraryBook = { id: number; title: string; author: string | null; publisher: string | null; coverUrl: string | null; createdAt: string; state: BookState; reads: ReadInfo[] }` — `reads`는 finishedAt 오름차순.
  - `type Library = { books: LibraryBook[]; byId: Map<number, LibraryBook>; name: (m: MemberId) => string | null }` — `books`는 createdAt 내림차순.
  - `buildLibrary(rows: LibraryRows): Library` — queue는 `priority, requested_at` 순, `otherBooks`는 다른 책들의 BookState(그들의 `otherBooks`는 `[]`).
- Produces (lib): `seoulToday(now?: Date): string` (YYYY-MM-DD), `formatSeoulMonthDay(iso: string): string` (`M/D`), `fetchLibrary(): Promise<Library>`, `fetchBookEvents(bookId: number): Promise<EventRow[]>` (created_at 오름차순), `qk.library = ['library']`, `qk.bookEvents(id: number) = ['bookEvents', id]`, `useLibrary()`, `useBookEvents(id: number)`, `subscribeLibrary(onChange: (c: { table: 'books' | 'requests' | 'reads' | 'events'; bookId: number | null }) => void): () => void`.

- [ ] **Step 1:** `library.test.ts`: `queue-order`(priority 우선, 같으면 requested_at), `other-books`(같은 ISBN 두 권이 서로의 otherBooks에), `sorted-newest-first`, `reads-sorted`, `unknown-member-name`(members에 없는 id → `name()`이 null). `date.test.ts`: `2026-12-20T15:30:00Z` → `seoulToday` `2026-12-21`, `formatSeoulMonthDay('2026-12-02T16:00:00Z')` → `12/3`. FAIL 확인.
- [ ] **Step 2:** 구현 → PASS.
- [ ] **Step 3:** `lib/library.test.ts` — supabase 모의(기존 `members.test.ts` 패턴): `fetchLibrary`가 books에 `.neq('status','ARCHIVED')`, requests·reads·members 네 표를 읽고 `buildLibrary` 결과를 돌려줌; 어느 하나 error면 throw. `realtime.test.ts`에 `subscribeLibrary`가 네 표를 한 채널에 `.on(...)`하고 payload의 `new.book_id ?? old.book_id`(books는 `id`)를 `bookId`로 넘기는지. FAIL → 구현 → PASS.
- [ ] **Step 4:** 마이그레이션 0015: `alter publication supabase_realtime add table public.books, public.requests, public.reads, public.events;` `phase1_realtime_books.test.sql`: `pg_publication_tables`에 네 표 존재. `supabase db reset && supabase test db` PASS.
- [ ] **Step 5:** `EntryGate.tsx`: 로그인 + active일 때 `subscribeLibrary` → `qk.library` 무효화, `bookId`가 있으면 `qk.bookEvents(bookId)`도. 기존 `EntryGate.test.tsx`에 구독·해제 확인 추가. i18n `member.unknown` ("알 수 없는 멤버" / "Unknown member").
- [ ] **Step 6:** `npm test && npm run typecheck && npm run lint` PASS.
- [ ] **Step 7:** Commit `feat(web): library 쿼리·책 기록 쿼리·책 표 Realtime`.

### Task 4: 책장·상세용 순수 함수

**Files:**
- Create: `apps/web/src/domain/shelf.ts`, `apps/web/src/domain/shelf.test.ts`, `apps/web/src/domain/journey.ts`, `apps/web/src/domain/journey.test.ts`, `apps/web/src/domain/eventLog.ts`, `apps/web/src/domain/eventLog.test.ts`
- Modify: `apps/web/src/i18n/{ko,en}.ts`

**Interfaces:**
- Consumes: `LibraryBook`, `availableActions` (Task 3, 기존).
- Produces:
  - `type ShelfFilter = 'all' | 'requestable' | 'reading' | 'readByMe' | 'mine'`; `filterShelf(books: LibraryBook[], filter: ShelfFilter, me: MemberId, query: string): LibraryBook[]` — `requestable` = `availableActions(b.state, me).primary.includes('request')`. 검색은 제목·저자, trim + `toLocaleLowerCase()` 부분 일치.
  - `statusLineKey(s: BookStatus): MessageKey` (`book.status.<s>.line`, 변수 `{holder}`, `{to}`, `{owner}`), `statusBadgeKey(s: BookStatus): MessageKey` (`book.status.<s>.badge`). 문구는 설계 5.4 표 그대로.
  - `type Journey = { owner: MemberId; readers: MemberId[]; now: { kind: 'reading'; holder: MemberId } | { kind: 'passing'; holder: MemberId; to: MemberId } | { kind: 'holding'; holder: MemberId } | null; waiting: MemberId[] }`; `journey(b: LibraryBook): Journey` — 설계 5.5-4 규칙 그대로 (readers = CIRCULATION 완독자 완독순, 주인도 읽었으면 포함; SEPARATE 제외; `now.reading`은 READING이고 보유자가 안 읽었을 때만; passing은 READY_TO_PASS·RETURNING·IN_TRANSIT; AT_HOME은 null; waiting은 queue에서 passTo 뺀 것).
  - `eventSentence(e: EventRow, name: (m: MemberId) => string): { key: MessageKey; vars: Record<string, string> }` — 타입별 키 `event.<TYPE>`. `EDIT`은 payload에 `changes`가 있으면 `event.EDIT.info`, `read`가 있으면 `event.EDIT.finished`. 모르는 타입은 `event.other`.
- [ ] **Step 1:** 테스트: `filter-each`(5종, 시드 표와 같은 모양의 작은 픽스처), `requestable-excludes-read-and-queued`, `search-trim-case`(Review Focus 4), `status-keys-all-statuses`(ARCHIVED 제외 6종 키가 ko/en에 존재), `journey` 케이스 — `simple-circulation`, `owner-returned-then-lent`(주인 반납 구간 안 보임), `separate-reader-excluded`, `lend-first-owner-read-later`, `holding`, `passing`, `at-home-null-now`; `eventSentence` — REGISTER·REQUEST·RECEIVE(`{from}→{to}`)·FINISH·HOLD·RECLAIM·CANCEL·SEPARATE_READ·ARCHIVE·EDIT 두 종·모르는 타입. FAIL 확인.
- [ ] **Step 2:** 구현 + i18n 키(상태 12, 이벤트 문장, 필터 칩 5 `shelf.filter.*`) ko/en → PASS. `npm test && npm run typecheck && npm run lint` PASS.
- [ ] **Step 3:** Commit `feat(domain): 책장 필터·상태 문구·여정·기록 문장`.

### Task 5: 책 RPC 호출 래퍼

**Files:**
- Create: `apps/web/src/lib/rpc.ts`, `apps/web/src/lib/books.ts`, `apps/web/src/lib/books.test.ts`
- Modify: `apps/web/src/lib/members.ts` (RpcError·toRpcError·rpc 호출 헬퍼를 `rpc.ts`로 옮기고 다시 export — 기존 import 깨지지 않게)

**Interfaces:**
- Produces (`lib/rpc.ts`): `RpcError`, `RpcErrorKey`, `callRpc<N extends keyof Functions>(name: N, args?: Functions[N]['Args']): Promise<Functions[N]['Returns']>` (기존 members.ts 로직 그대로 이동).
- Produces (`lib/books.ts`): `requestBook(id: number)`, `cancelRequest(id: number)`, `finishReading(id: number, finishedOn: string)`, `markReceived(ids: number[])`, `reclaimBook(id: number)`, `markReadSeparately(id: number, finishedOn: string)`, `archiveBook(id: number)`, `updateBookInfo(id: number, i: BookInfoInput)` — 전부 `Promise<void>`, 실패 시 `RpcError`. `updateBookInfo`는 보내기 전 `normalizeBookInfo`.
- [ ] **Step 1:** `books.test.ts`: 각 함수가 맞는 RPC 이름·인자(`p_book_id`, `p_finished_on`, `p_book_ids`, `p_title`…)로 부름 / `P0001 error.sameIsbnBusy` → `RpcError.key` 같음 / 모르는 메시지 → `error.unknown`. 기존 `members.test.ts`가 그대로 통과해야 함. FAIL 확인.
- [ ] **Step 2:** 구현 → `npm test && npm run typecheck && npm run lint` PASS.
- [ ] **Step 3:** Commit `feat(web): 책 RPC 호출 래퍼 (rpc 헬퍼 분리)`.

### Task 6: 탭 바·라우트·책장 화면

**Files:**
- Create: `apps/web/src/components/TabBar.tsx`, `apps/web/src/components/TabBar.test.tsx`, `apps/web/src/components/AppShell.tsx`, `apps/web/src/components/BookCover.tsx`, `apps/web/src/pages/Shelf.tsx`, `apps/web/src/pages/Shelf.test.tsx`
- Modify: `apps/web/src/App.tsx`, `apps/web/src/i18n/{ko,en}.ts`

**Interfaces:**
- Consumes: `useLibrary`, `useMe`, `filterShelf`, `statusBadgeKey`.
- Produces: 라우트 `/shelf`, `/books/:id`(Task 7이 채움, 이번엔 자리만 둬도 됨), `AppShell`(하단 탭 바 + `<Outlet/>`; `/`, `/shelf`, `/books/:id`, `/me`를 감쌈, `/admin`·`/check`는 제외). `BookCover({ title, coverUrl, size: 'card' | 'large' })` — coverUrl 없거나 로드 실패(`onError`) 시 토큰 색 바탕에 제목 글자.
- [ ] **Step 1:** 테스트: TabBar — 세 탭(홈·책장·나), 현재 경로 탭 `aria-current="page"` / Shelf — 칩 5개 기본 `전체`, 칩 누르면 목록 바뀜, 검색창 입력으로 거름, 카드 안에 `button` 없음(카드는 링크 하나), 카드 탭 → `/books/<id>`, 필터 결과 없음 문구 `shelf.emptyFiltered`, 책 0권 문구 `shelf.empty`, 로딩 실패 시 [다시 해 보기](`common.retry`) / BookCover — 이미지 오류 시 대체 표지. FAIL 확인.
- [ ] **Step 2:** 구현 (2열 그리드, 제목 2줄 말줄임, 상태 뱃지, 검색창 `type="search"`) → `npm test && npm run typecheck && npm run lint` PASS.
- [ ] **Step 3:** Commit `feat(web): 하단 탭 바와 책장 화면`.

### Task 7: 책 상세 화면 (보기)

**Files:**
- Create: `apps/web/src/pages/BookDetail.tsx`, `apps/web/src/pages/BookDetail.test.tsx`
- Modify: `apps/web/src/App.tsx`, `apps/web/src/i18n/{ko,en}.ts`

**Interfaces:**
- Consumes: `useLibrary`, `useBookEvents`, `useMe`, `journey`, `statusLineKey`, `eventSentence`, `availableActions(...).note`, `BookCover`, `formatSeoulMonthDay`.
- Produces: `BookDetail`가 버튼 자리에 `<BookActions book={...} me={...} />`를 렌더 (Task 8이 만듦; 이 Task에선 빈 컴포넌트로 시작해도 됨).
- [ ] **Step 1:** 테스트: 주인 줄 `🏠 {name}의 책`, 내 책이면 `🏠 내 책` / 상태 한 줄 6종 중 READING·READY_TO_PASS·HOLDING 렌더 / note 문구(`readDone` 등) / 여정이 `journey` 순서대로 + 주인 표시 / 완독자 목록에 따로 읽은 사람은 `book.readSeparately` 표시 / 기록은 기본 접힘, 펼치면 `eventSentence` 문장 + `M/D` / 없는 id·숫자 아닌 id → `book.notFound` + [책장으로] / `archived-while-open`(Review Focus 3: 렌더 후 library 모의 데이터에서 책 제거 → notFound) / 이름 없는 멤버 → `member.unknown`. FAIL 확인.
- [ ] **Step 2:** 구현 (상단 [뒤로] = `navigate(-1)`, 히스토리 없으면 `/shelf`) → `npm test && npm run typecheck && npm run lint` PASS.
- [ ] **Step 3:** Commit `feat(web): 책 상세 — 상태·여정·완독자·기록`.

### Task 8: 상세의 버튼 (`BookActions`)

**Files:**
- Create: `apps/web/src/components/BookActions.tsx`, `apps/web/src/components/BookActions.test.tsx`, `apps/web/src/components/BookInfoForm.tsx`, `apps/web/src/components/BookInfoForm.test.tsx`
- Modify: `apps/web/src/i18n/{ko,en}.ts`

**Interfaces:**
- Consumes: `availableActions`, `lib/books.ts` 8개 함수, `RpcError`, `seoulToday`, `validateBookInfo`, `qk.library`, `qk.bookEvents`.
- Produces: `BookActions({ book: LibraryBook; me: MemberId })`, `BookInfoForm({ book: LibraryBook; onDone: () => void })`.
- 동작은 설계 5.6 표 그대로: primary는 큰 버튼, more는 [더보기] 펼침 안. `cancel`·`archive`는 화면 안 2단계 확인, `finish`·`separate`는 날짜 칸(`type="date"`, 기본 `seoulToday()`, `max`=오늘) + [확인], `edit`은 `BookInfoForm`. 성공 → `qk.library`·`qk.bookEvents(id)` 무효화 + 완료 문구 한 줄, `archive` 성공 → `/shelf`. 실패 → `t(err.key)`.
- [ ] **Step 1:** 테스트: `availableActions` 결과대로만 버튼(보유자 READING → [다 읽었어요], 읽은 멤버 → 버튼 없음 + 안내) / `owner-at-home-label`(주인·AT_HOME·안 읽음 → `book.action.startReading` "지금 읽을래요", 그 외 `book.action.request` "읽고 싶어요") / `cancel`·`archive` 첫 클릭은 확인 문구만, 두 번째에 RPC / 날짜 칸 기본값 오늘, 빈 값이면 [확인] 꺼짐 / `double-tap-single-call`(Review Focus 2: 확인 두 번 연속 클릭 → `finishReading` 1회) / `RpcError('error.sameIsbnBusy')` → 사전 문구 / 성공 시 invalidate 두 키 / archive 성공 → `/shelf` / BookInfoForm — 기존 값 채움, 위반 칸 안내(`cover-http`), 저장 시 `updateBookInfo` 인자 trim. FAIL 확인.
- [ ] **Step 2:** 구현 → `npm test && npm run typecheck && npm run lint` PASS.
- [ ] **Step 3:** Commit `feat(web): 책 상세 버튼 — 신청·취소·다 읽었어요·받았어요·돌려받기·따로 읽었어요·빼기·정보 수정`.

### Task 9: 문서·전체 검증·체크리스트

**Files:**
- Modify: `docs/db-schema.md` (6장 RPC 표에 `update_book_info`, 실패 키 목록에 `error.badBookInfo`, 7장 Realtime 발행 표 네 개 추가), `docs/phase0-checklist.md` (H 표 신설), `CLAUDE.md` 폴더 구조의 pages 목록이 맞는지만 확인
- Create: `docs/deploy/2026-12-21-phase1-3a.md`

- [ ] **Step 1:** `docs/db-schema.md` 갱신.
- [ ] **Step 2:** `phase0-checklist.md`에 `## H. 1단계-3a 책장·상세 (실기기)` 표: H1 두 폰 실시간(한쪽 [읽고 싶어요] → 다른 폰 책장·상세가 새로고침 없이 바뀜), H2 375px에서 카드·버튼 겹침 없음, H3 표지 없는 책 대체 표지, H4 [다 읽었어요] 날짜 칸이 아이폰 날짜 선택기로 열리고 오늘 이후 선택 불가.
- [ ] **Step 3:** 배포 체크리스트: ① `supabase db push`(0014·0015 두 개만 나오는지) ② 운영에서 `select tablename from pg_publication_tables where pubname='supabase_realtime'`에 네 표 ③ merge = 웹 배포(맨 마지막, Lois 확인) ④ 폰으로 H1~H4. 각 단계 되돌리기 한 줄 (0014: `drop function public.update_book_info(bigint,text,text,text,text)`, 0015: `alter publication supabase_realtime drop table ...`, `supabase migration repair --status reverted`).
- [ ] **Step 4:** 전체 검증: `npm test`, `npm run typecheck`, `npm run lint`, `npm run test:scripts`, `npm run gen:pgtap && git status --porcelain supabase/tests/scenarios`(빈 출력), `npm run check:functions && npm run test:functions`, `supabase db reset && supabase test db` 전부 통과. 로컬 `npm run dev`로 시드 책이 책장에 8권, 필터·상세·버튼 한 번씩.
- [ ] **Step 5:** Commit `docs: 1단계-3a 스키마·실기기 항목·배포 체크리스트`.
