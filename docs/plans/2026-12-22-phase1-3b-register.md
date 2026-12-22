# 1단계-3b 책 등록 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 친구가 책장에서 [+ 책 등록]을 눌러 제목이나 저자로 책을 찾고(신간 포함), 주인과 등록 방식을 골라 등록하면 그 책의 상세 화면으로 간다. 검색에 없으면 직접 입력한다.

**Architecture:** Edge Function `book-search`에 새 모드 `find`를 더해, 정보나루·국중도를 제목·저자로 동시에 4번 부르고 순수 함수로 다듬고 합쳐 `FoundBook[]`을 돌려준다(설계 4.2 A안). 앱은 `/register` 화면에서 그 결과를 TanStack Query로 받고, 확인 단계에서 기존 RPC `register_book`을 부른다. DB는 `register_book`에 `update_book_info`와 같은 값 검증을 더하는 마이그레이션 0016 하나.

**Tech Stack:** Supabase Postgres 17 + pgTAP, Deno 2 Edge Functions (`@std/assert`), React 19 + Vite + TS strict + Tailwind, `react-router` v8, `@tanstack/react-query` v5, vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-22-phase1-3b-register-design.md` (Lois 승인 2026-12-22). 값 규칙은 `apps/web/src/domain/bookInfo.ts`, 등록 전이는 `docs/db-schema.md` 4장 T1·T2·T2b.

## Global Constraints
- 상태 변경은 RPC로만. 클라이언트는 `books`를 직접 쓰지 않는다. 등록은 `register_book`.
- RPC 실패는 `raise exception using errcode = 'P0001', message = '<i18n 키>'`. `register_book`의 오류 코드: `p_mode` null·제목 null/빈칸(공백 제거 후) → `error.badState` (기존 그대로), 제목 200자 초과·저자/출판사 100자 초과·표지 규칙 위반·ISBN 형식 위반 → `error.badBookInfo`.
- 값 규칙(설계 5.6): 앞뒤 공백 제거(`public._trim_ws`와 같은 공백 집합), 제목 1~200자, 저자·출판사 ≤100자(빈칸 → null), 표지 null 또는 `https://`로 시작 ≤500자, ISBN null 또는 숫자 13자리. 길이는 코드 포인트 기준.
- 마이그레이션 파일명: `20261222000001_0016_register_book_validation.sql`. `create or replace function`으로 시그니처 유지 → `database.types.ts` 변경 없음. 권한 회수·부여 줄을 다시 적어 둔다.
- 외부 API 키(`DATA4LIBRARY_KEY`, `NL_KEY`)는 Edge Function 환경변수만. `find` 응답에 `raw`·요청 URL·상위 오류 원문을 넣지 않는다. 로그에도 URL을 남기지 않는다.
- 정보나루 검색 파라미터는 `title` / `author` (`keyword` 금지). 국중도는 `title` / `author`, `page_size` 10.
- 화면 문구는 전부 `src/i18n/{ko,en}.ts` 키, 둘 다 채움. 금지어("웹앱, PWA, 브라우저, 캐시, 권한, 서버, 에러 코드")는 `i18n.test.ts`가 검사. 한국어 주어 조사는 `i18n/particle.ts`의 `withSubject(name)`.
- 색·간격은 `tokens.css` 변수(Tailwind 테마)만, 임의 hex 금지. 375px, 터치 영역 `min-h-11` 이상. `components/ui.tsx`의 `Button`·`Note`·`inputClass`, `BookCover` 재사용. 모달·토스트 라이브러리 추가 금지 (확인 단계는 화면 안).
- TypeScript `any` 금지.
- 시드·테스트엔 가상 닉네임만 (보리·모모·두부·콩이·밤톨).
- 비목표: 등록 알림·배지(3c), 장르·키워드·출간일·쪽수 저장(5번), 바코드·표지 사진.
- 원격 `db push`·함수 배포·merge는 **이 계획에서 하지 않는다** (Task 7에서 체크리스트만, Lois 확인 후).

## Review Focus
1. **[등록하기] 연타** — 같은 책이 두 권 생기면 안 된다. 빠르게 두 번 눌러도 `register_book`은 한 번. (Task 6 `double-tap-registers-once`)
2. **빨리 치기** — "고"로 검색한 응답이 "고래" 응답보다 늦게 와도 화면엔 "고래" 결과만. (Task 5 `stale-response-ignored`)
3. **외부 한 곳이 죽음** — 정보나루가 시간 초과여도 국중도 결과로 목록이 나오고 오류 문구는 안 보인다. 넷 다 실패할 때만 실패 문구. (Task 3 `partial-failure-keeps-results`, `all-failed-502`)
4. **같은 책이 두 출처에서 다른 ISBN 형식** — 국중도 `EA_ISBN`이 10자리, 정보나루가 13자리여도 한 줄로 합쳐지고 표지는 정보나루 것. (Task 2 `merge-isbn10-and-13`)
5. **주인을 다른 사람으로 고르고 "이미 읽었어요"** — 완독 기록은 고른 주인에게 들어가고(기존 RPC), 확인 창 문구는 3인칭("모모가 이미 읽었어요"). (Task 6 `owner-other-third-person`)

---

### Task 1: `register_book` 값 검증 (0016)과 공유 검증 표

**Files:**
- Modify: `apps/web/src/domain/bookInfo.ts`, `apps/web/src/domain/bookInfo.test.ts`, `apps/web/src/domain/scenarios/book-info-cases.json`, `scripts/gen-pgtap-book-info.mjs`, `supabase/tests/phase1_rpc_flow.test.sql`(필요 시 기대값만)
- Create: `supabase/migrations/20261222000001_0016_register_book_validation.sql`, `supabase/tests/phase1_register_validation.test.sql`
- Generated: `supabase/tests/scenarios/bookInfo.test.sql`, `supabase/tests/scenarios/registerInfo.test.sql`

**Interfaces:**
- Produces: `type RegisterInfoInput = BookInfoInput & { isbn: string | null }`, `normalizeRegisterInfo(i: RegisterInfoInput): RegisterInfoInput` (`normalizeBookInfo` + isbn 공백 제거, 빈칸 → null), `validateRegisterInfo(i: RegisterInfoInput): { ok: true } | { ok: false; field: keyof RegisterInfoInput }` (`validateBookInfo` 다음에 isbn `/^\d{13}$/`).
- SQL `public.register_book(...)` 시그니처 그대로, 저장값은 공백 제거된 값.

- [ ] **Step 1:** `book-info-cases.json`에 케이스 추가 (기존 케이스엔 `isbn` 없음 = null로 취급): `isbn-ok`(`"9788982819278"` ok), `isbn-trim`(`" 9788982819278 "` ok), `isbn-empty`(`""` ok → null), `isbn-12`(`"978898281927"` → isbn), `isbn-dash`(`"978-89-8281-927-8"` → isbn), `isbn-x`(`"978898281927X"` → isbn).
- [ ] **Step 2:** `bookInfo.test.ts`에 JSON `it.each`로 `validateRegisterInfo(normalizeRegisterInfo({...input, isbn: input.isbn ?? null}))`의 `ok`/`field` 일치. 기존 `validateBookInfo` 검사는 `isbn` 키가 있는 케이스를 건너뛴다. `cd apps/web && npx vitest run src/domain/bookInfo.test.ts` → FAIL.
- [ ] **Step 3:** `bookInfo.ts`에 세 정의 추가 → PASS.
- [ ] **Step 4:** `gen-pgtap-book-info.mjs`가 파일 두 개를 만든다: 기존 `bookInfo.test.sql`(isbn 키 없는 케이스만, 지금과 같은 바이트), 새 `registerInfo.test.sql`(전체 케이스를 `register_book(isbn, title, author, publisher, cover, <보리>, 'READ_NOW')`로; ok → `lives_ok`, 실패 → `throws_ok(..., 'P0001', <코드>)`. 코드는 field가 `title`이고 공백 제거 후 빈 제목이면 `error.badState`, 나머지는 `error.badBookInfo`).
- [ ] **Step 5:** `phase1_register_validation.test.sql`: `register_book(' 9788982819278 ', ' 고래 ', '', ' 문학동네 ', '', 주인, 'ALREADY_READ')` → 저장된 행이 `isbn '9788982819278', title '고래', author null, publisher '문학동네', cover_url null` / `http://` 표지 → `error.badBookInfo`이고 책 행이 늘지 않음 / 거부돼도 `events` 늘지 않음.
- [ ] **Step 6:** `npm run gen:pgtap && supabase db reset && supabase test db` → 새 테스트 FAIL, 기존은 PASS.
- [ ] **Step 7:** 마이그레이션 0016: `register_book` 본문 앞쪽에서 `public._trim_ws`로 다듬고(빈칸 → null), 순서대로 mode null·제목 빈칸 → `badState`, 주인 active 검사(기존), 값 규칙 → `badBookInfo`, 그다음 기존 INSERT·reads·REGISTER 그대로(다듬은 값 사용). `update_book_info`(0014)의 검사 식을 그대로 옮겨 쓴다.
- [ ] **Step 8:** `supabase db reset && supabase test db` → 전부 PASS (시드 8권도 그대로 들어가야 함). `cd apps/web && npm test` PASS.
- [ ] **Step 9:** Commit `feat(db): register_book도 책 정보 값 규칙으로 검사 (0016)`.

### Task 2: 검색 결과 다듬기·합치기 (순수 함수)

**Files:**
- Create: `supabase/functions/_shared/book-find.ts`, `supabase/functions/_shared/book-find.test.ts`
- Use: `supabase/functions/_shared/fixtures/real-*.json` (8개, 이미 있음), `isbn10to13` (`book-search-request.ts`)

**Interfaces:**
- Produces:
  - `type FoundBook = { isbn13: string | null; title: string; author: string | null; publisher: string | null; coverUrl: string | null; pubYear: string | null }`
  - `cleanTitle(s: string): string`, `cleanAuthor(s: string | null): string | null`, `httpsCover(s: string | null): string | null`
  - `foundFromD4l(raw: unknown): FoundBook[]` (`response.docs[].doc`), `foundFromNl(raw: unknown): FoundBook[]` (`docs[]`)
  - `mergeFound(lists: FoundBook[][], limit = 30): FoundBook[]`

- [ ] **Step 1: 실패하는 테스트** (`deno test`, 이름은 그대로):
  - `clean-title`: `cleanTitle('주와 연 :청예 장편소설 ')` → `'주와 연'`; `cleanTitle('0 영 ZERO 零')` → 그대로; 201자 → 200자로 자름.
  - `clean-author`: `'저자 : 청예'` → `'청예'`; `'지은이: 천명관'` → `'천명관'`; `'천명관 (지은이)'` → `'천명관'`; `'저자 : 시마다 소지 ;역자 : 한희선;'` → `'시마다 소지, 한희선'`; `'원작자 : 구스미 마사유키;저자 : 다니구치 지로'` → `'구스미 마사유키, 다니구치 지로'`; `'시마다 소지 지음 ;김소영 옮김'` → `'시마다 소지, 김소영'`; `''` → `null`; 101자 → 100자. (규칙: `;`로 나눔 → 각 조각에서 `역할 :`·`역할:` 앞말, `(역할)` 뒷말, 끝의 ` 지음`·` 옮김`·` 글`·` 그림` 제거 → 빈 조각 버림 → `, `로 잇기)
  - `https-cover`: `http://image.aladin.co.kr/a.jpg` → `https://image.aladin.co.kr/a.jpg`; `''` → null; `ftp://x` → null; 501자 → null.
  - `d4l-fixture`: `foundFromD4l(real-d4l-title-juwayeon)`의 첫 항목 = `{ isbn13: '9791168343887', title: '주와 연', author: '청예', ... }`, 모든 `coverUrl`이 null 또는 `https://`.
  - `nl-fixture-drops-ebooks`: `foundFromNl(real-nl-author-cheonmyeonggwan)`에 `EBOOK_YN='Y'` 항목과 ISBN 빈 항목이 없음. `real-nl-empty` → `[]`.
  - `merge-dedupe-order`: 리스트 `[[A(isbn1, cover x)], [A'(isbn1, cover null, publisher p)], [B(isbn2)]]` → `[A(cover x, publisher p), B]`.
  - `merge-isbn10-and-13`: 국중도 `EA_ISBN` 10자리(`'8982819278'`)가 13자리(`'9788982819278'`)로 바뀌어 정보나루 항목과 합쳐짐.
  - `merge-limit`: 40개 입력 → 30개.
  - `merge-null-isbn-kept`: isbn13 null 항목은 합치지 않고 각각 남음.
- [ ] **Step 2:** `npm run test:functions` → FAIL (모듈 없음).
- [ ] **Step 3:** `book-find.ts` 구현. 국중도는 `EBOOK_YN === 'Y'`와 ISBN이 10·13자리 숫자가 아닌 것 제외, 10자리는 `isbn10to13`. 정보나루 `pubYear`는 `publication_year`, 국중도는 `PUBLISH_PREDATE` 앞 4자리. 출판사 100자 자름. 제목이 다듬은 뒤 빈칸이면 그 항목 버림.
- [ ] **Step 4:** `npm run test:functions && npm run check:functions` → PASS.
- [ ] **Step 5:** Commit `feat(books): 검색 결과 다듬기·합치기 (정보나루·국중도)`.

### Task 3: `book-search`의 `find` 모드

**Files:**
- Modify: `supabase/functions/_shared/book-search-request.ts`(+ `.test.ts`), `supabase/functions/_shared/book-find.ts`(+ `.test.ts`), `supabase/functions/book-search/index.ts`, `apps/web/src/pages/check/BookSection.tsx`(바뀌는 게 없으면 손대지 않음)

**Interfaces:**
- Consumes: Task 2 전부.
- Produces:
  - 요청 `{ mode: 'find', query: string }` (공백 제거 후 1~100자, 아니면 400 `bad_request`).
  - `findBooks(query: string, fetchJson: (source: 'd4l' | 'nl', by: 'title' | 'author') => Promise<unknown | null>): Promise<FoundBook[] | null>` — `null`이면 네 곳 다 실패. `fetchJson`이 null이면 그 한 곳 실패(오류 응답 감지 포함).
  - HTTP: `200 { results: FoundBook[] }` / 넷 다 실패 `502 { error: 'upstream' }` / 인증 없음 401 (기존 그대로).

- [ ] **Step 1: 실패하는 테스트:** 파서 `find-mode`(`{mode:'find', query:'  고래 '}` → `{mode:'find', query:'고래'}`, 빈 query·101자 → null). `findBooks`: `merge-order`(가짜 fetch가 네 fixture를 돌려줄 때 결과 첫 항목은 정보나루 제목 결과), `partial-failure-keeps-results`(정보나루 둘 다 null → 국중도 결과만, null 아님), `all-failed-502`(넷 다 null → `null`), `empty-is-not-failure`(넷 다 0건 → `[]`), `calls-four`(가짜 fetch가 정확히 4번, 인자 조합 4가지).
- [ ] **Step 2:** `npm run test:functions` → FAIL.
- [ ] **Step 3:** 파서에 `find` 추가. `findBooks`는 `Promise.all`로 4번 동시에, 결과 순서는 `[d4l title, nl title, d4l author, nl author]` → `mergeFound`.
- [ ] **Step 4:** `index.ts`: `find`면 키 두 개 확인(없으면 500 `server_misconfigured`), 실제 `fetchJson`은 기존 `getJson` + `detectUpstreamError`/`detectNlError`로 실패를 null로. 정보나루 `srchBooks`는 `pageNo 1, pageSize 10`, 국중도는 `page_no 1, page_size 10`. 기존 `search` 모드의 `keyword` → `title`로 바꾼다(설계 5.2, 점검 화면 응답 모양은 그대로).
- [ ] **Step 5:** `npm run test:functions && npm run check:functions` → PASS.
- [ ] **Step 6: 로컬 실호출 확인** (키는 `supabase/functions/.env.local`에 있음): `supabase functions serve book-search --env-file supabase/functions/.env.local` 띄우고, 시드 계정 로그인 토큰(관리 API `auth/v1/admin/generate_link` → `verify` 리디렉트 주소의 `access_token`)으로 `{"mode":"find","query":"주와 연"}`, `{"mode":"find","query":"기울어진 저택의 범죄"}`, `{"mode":"find","query":"천명관"}` 호출 → 각각 200, 결과에 해당 책 있음, 응답 본문에 `authKey`·`cert_key`·키 값 없음(`grep -c`로 0). 토큰 없이 → 401. 결과를 작업 보고에 적는다.
- [ ] **Step 7:** Commit `feat(books): book-search find 모드 — 정보나루·국중도 제목·저자 함께 검색`.

### Task 4: 앱 데이터 층 — 검색 호출, 등록 호출, 활성 멤버, 같은 책 판단

**Files:**
- Create: `apps/web/src/domain/register.ts`, `apps/web/src/domain/register.test.ts`, `apps/web/src/lib/bookSearch.ts`, `apps/web/src/lib/bookSearch.test.ts`
- Modify: `apps/web/src/lib/books.ts`(+ `books.test.ts`), `apps/web/src/lib/queries.ts`, `apps/web/src/lib/library.ts`, `apps/web/src/domain/library.ts`(+ `library.test.ts`)

**Interfaces:**
- Consumes: Task 1 `RegisterInfoInput`·`normalizeRegisterInfo`, Task 3 HTTP 응답.
- Produces:
  - `domain/register.ts`: `type FoundBook` (Task 2와 같은 모양, 앱 쪽 정의), `type RegisterMode = 'READ_NOW' | 'ALREADY_READ' | 'LEND_FIRST'` (기존 `domain/types.ts`에 있으면 그것을 재사용), `inClub(books: LibraryBook[], isbn: string | null): boolean` (isbn null이면 false), `fromFound(f: FoundBook): RegisterInfoInput`, `fromManual(v: { title: string; author: string; publisher: string }): RegisterInfoInput` (isbn·coverUrl null).
  - `lib/bookSearch.ts`: `searchBooks(query: string): Promise<FoundBook[]>` — `callFunction('book-search', {mode:'find', query})`, 실패면 `throw new Error(code)`.
  - `lib/queries.ts`: `qk.bookSearch(q: string)`, `useBookSearch(q: string)` — `enabled: q.trim() !== ''`, `staleTime` 5분, `retry: 0`.
  - `lib/books.ts`: `registerBook(i: RegisterInfoInput, owner: string, mode: RegisterMode): Promise<number>` — `normalizeRegisterInfo` 후 `register_book` 호출, 새 책 id 반환. 오류는 기존 `guard`로 `RpcError`.
  - `Library.activeMembers: { id: string; name: string }[]` — `fetchLibrary`의 members select에 `status` 추가, `buildLibrary`가 `status === 'active'`만 이름순으로.

- [ ] **Step 1: 실패하는 테스트:** `register.test.ts` — `inClub` (같은 isbn 있음 true / 없음 false / null false), `fromFound`(필드 매핑), `fromManual`(빈 저자 → `''` 그대로 넘기고 정규화는 `registerBook`이 함). `bookSearch.test.ts` — 성공 시 `results` 반환, 502 → throw. `books.test.ts` — `registerBook`이 다듬은 값과 `p_owner_id`·`p_mode`로 RPC를 부르고 숫자 id 반환. `library.test.ts` — `activeMembers`에 pending·removed 없음, 이름순.
- [ ] **Step 2:** `cd apps/web && npm test` → 새 테스트 FAIL.
- [ ] **Step 3:** 구현 → `npm test && npm run typecheck && npm run lint` PASS.
- [ ] **Step 4:** Commit `feat(web): 책 찾기·등록 호출과 활성 멤버 목록`.

### Task 5: 등록 화면 — 검색과 직접 입력 (`/register`)

**Files:**
- Create: `apps/web/src/pages/Register.tsx`, `apps/web/src/pages/Register.test.tsx`, `apps/web/src/components/BookInfoFields.tsx`
- Modify: `apps/web/src/components/BookInfoForm.tsx`(칸·검증을 `BookInfoFields`로 옮기고 수정 동작은 그대로, 기존 테스트 통과 유지), `apps/web/src/App.tsx`(`/register` 라우트, `AppShell` 안), `apps/web/src/pages/Shelf.tsx`(제목 줄 [+ 책 등록], 빈 상태 [책 등록하기]), `apps/web/src/i18n/{ko,en}.ts`

**Interfaces:**
- Consumes: Task 4 `useBookSearch`, `inClub`, `useLibrary`, `BookCover`.
- Produces: `Register` 화면 상태 `step: { kind: 'search' } | { kind: 'manual' } | { kind: 'confirm'; info: RegisterInfoInput; coverUrl: string | null }` — Task 6이 `confirm` 단계를 채운다(이 Task에선 `confirm`이면 책 요약만 보여 주는 자리표시).
- `BookInfoFields({ values, onChange, bad, fields })` — `fields`로 보일 칸 선택(수정: 4칸, 직접 입력: 제목·저자·출판사).

- [ ] **Step 1: 실패하는 테스트** (`Register.test.tsx`, `useBookSearch`·`useLibrary` 모킹, 가짜 타이머):
  - `debounced-search`: "고래" 입력 → 400ms 전엔 호출 없음, 뒤에 `query '고래'`로 한 번.
  - `blank-query-no-call`: `"   "` → 호출 없음, 결과·실패 문구 없음.
  - `stale-response-ignored`: "고" 응답이 "고래" 응답보다 늦게 와도 "고래" 결과만 보임.
  - `states`: 검색 중 `register.searching` / 0건 `register.noResults` / 실패 `register.searchFailed` / 어느 상태든 `register.manualLink` 보임.
  - `in-club-warning`: `library`에 같은 ISBN 책이 있으면 그 줄에 `register.inClub`.
  - `pick-opens-confirm`: 결과 줄(버튼) 누름 → 확인 단계(제목 보임).
  - `manual-prefill-and-validate`: "모르는책" 입력 후 직접 입력 → 제목 칸에 "모르는책"; 제목 지우고 [다음] → `bookInfo.error.title`, 확인 단계로 안 감; 표지 칸 없음.
  - `shelf-entry`: 책장 제목 줄 링크와 빈 상태 버튼이 `/register`로.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** 구현. 검색창 `autoFocus`, `maxLength={100}`, `type="search"`. 디바운스는 상태 하나(`useEffect` + `setTimeout`, 400ms)로 `useBookSearch(debounced)` — 늦은 응답은 쿼리 키가 달라 자연히 무시된다. 결과 줄: `BookCover size="card"` · 제목 · 저자 · 출판사 · 출간 연도. 위 [뒤로]는 `book.back` 재사용, 직접 입력·확인 단계에선 검색 단계로(검색어 유지), 검색 단계에선 책장으로.
- [ ] **Step 4:** i18n (ko 그대로, en은 자연스럽게): `register.title` 책 등록 / `register.hint` 제목이나 저자를 쳐 보세요 / `register.searchLabel` 제목이나 저자 / `register.searching` 찾는 중이에요 / `register.noResults` 검색 결과가 없어요 / `register.searchFailed` 지금은 책을 찾을 수 없어요. 직접 입력할 수 있어요 / `register.inClub` 이미 모임에 있는 책이에요 / `register.manualLink` 찾는 책이 없어요 → 직접 입력 / `register.manualTitle` 직접 입력 / `shelf.add` + 책 등록 / `shelf.addFirst` 책 등록하기. [다음]은 `common.next`.
- [ ] **Step 5:** `npm test && npm run typecheck && npm run lint` PASS.
- [ ] **Step 6:** Commit `feat(web): 책 등록 화면 — 검색과 직접 입력`.

### Task 6: 확인 단계와 등록

**Files:**
- Modify: `apps/web/src/pages/Register.tsx`(+ test), `apps/web/src/pages/BookDetail.tsx`(+ test), `apps/web/src/i18n/{ko,en}.ts`
- Create (선택): `apps/web/src/components/RegisterConfirm.tsx`

**Interfaces:**
- Consumes: Task 4 `registerBook`, `Library.activeMembers`, `useMe`; Task 5 `step.kind === 'confirm'`.
- Produces: 성공 시 `navigate('/books/' + id, { state: { notice: 'register.done' } })`. `BookDetail`은 `location.state?.notice`가 `'register.done'`이면 상단에 그 문구를 한 번 보여 준다(뒤로 갔다 다시 와도 반복 안 되게 `replace`로 state 비움).

- [ ] **Step 1: 실패하는 테스트:**
  - `owner-default-me`: 주인 칩 중 "나"(`register.ownerMe`)가 선택됨, 칩은 `activeMembers` 전원.
  - `mode-required`: 방식 안 고르면 [등록하기](`register.submit`) disabled; 하나 고르면 enabled.
  - `owner-other-third-person`: 주인을 모모로 → 방식 문구가 `register.mode.ALREADY_READ.other`(`{nameSubj}` = `withSubject('모모')`)로 바뀜.
  - `submit-calls-rpc`: 모모·ALREADY_READ로 등록 → `registerBook(info, 모모 id, 'ALREADY_READ')` 한 번, 성공 시 `/books/<id>`로 이동.
  - `double-tap-registers-once`: [등록하기] 두 번 빠르게 → `registerBook` 한 번 (ref 잠금, `useBookAction`과 같은 방식).
  - `submit-failure`: `RpcError('error.badBookInfo')` → 그 i18n 문구, 확인 단계 유지.
  - `detail-shows-notice`: `BookDetail`을 `state.notice='register.done'`으로 열면 `register.done` 보임.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** 구현. 성공 뒤 `qk.library` 무효화를 기다린 다음 이동(상세가 새 책을 바로 찾도록). 방식 3개는 라디오 그룹(각 줄 `min-h-11`).
- [ ] **Step 4:** i18n: `register.owner` 책 주인 / `register.ownerMe` 나 / `register.modeLabel` 어떻게 등록할까요? / `register.mode.READ_NOW.self` 지금 읽을래요 / `register.mode.ALREADY_READ.self` 이미 읽었어요 / `register.mode.LEND_FIRST.self` 안 읽었지만 먼저 빌려줄래요 / `register.mode.READ_NOW.other` {nameSubj} 지금 읽어요 / `register.mode.ALREADY_READ.other` {nameSubj} 이미 읽었어요 / `register.mode.LEND_FIRST.other` {nameSubj} 안 읽었지만 먼저 빌려줘요 / `register.submit` 등록하기 / `register.done` 등록했어요.
- [ ] **Step 5:** `npm test && npm run typecheck && npm run lint` PASS.
- [ ] **Step 6:** Commit `feat(web): 등록 확인 단계 — 주인·방식 고르고 등록`.

### Task 7: 문서·전체 검증·배포 체크리스트

**Files:**
- Modify: `docs/phase0-checklist.md`, `docs/db-schema.md`, `supabase/functions/_shared/fixtures/README.md`
- Create: `docs/deploy/2026-12-22-phase1-3b.md`

- [ ] **Step 1:** `phase0-checklist.md`: E2 결과에 정정("`keyword` 대신 `title`이면 신간도 나옴, 1~2달 신간은 국중도로", 설계 4.1), E3에 "정보나루 표지 대부분 https, http는 https로 바꿔 저장, 국중도 표지는 드묾", E8에 Task 3 Step 6 결과. 새 **I 표 (1단계-3b 실기기)**: I1 검색창 키보드·결과 누르기 / I2 신간 1권 검색해서 등록 / I3 표지가 깨지지 않음 / I4 직접 입력 등록 / I5 375px 등록 화면·확인 단계.
- [ ] **Step 2:** `db-schema.md`: 9장 1번을 "`book-search` `find` → 정보나루·국중도 제목·저자 검색 합치기", `register_book` 행에 값 규칙과 오류 코드(Global Constraints 그대로). fixtures README에 `real-*` 설명(언제·무엇·키 제거).
- [ ] **Step 3:** 배포 체크리스트 (3a 문서 형식): 0 시작 전 확인 → 1 `supabase migration list --remote` → `supabase db push --remote --dry-run`(0016만) → `supabase db push --remote` / 되돌리기(0014의 `register_book` 정의로 `create or replace` + `migration repair --status reverted 20261222000001`) → 2 `supabase functions deploy book-search` / 되돌리기(main의 이전 커밋에서 다시 deploy) → 3 merge = 웹 배포(맨 마지막) → 4 폰 I1~I5. 운영 시험 책은 이제 앱에서 등록(출시 전 초기화 대상).
- [ ] **Step 4: 전체 검증:** `supabase db reset && supabase test db`, `npm run test:functions && npm run check:functions`, `cd apps/web && npm test && npm run typecheck && npm run lint && npm run build`. 번들 키 검사: `grep -rE "DATA4LIBRARY|NL_KEY|authKey|cert_key" apps/web/dist` → 0건. 결과를 작업 보고에 적는다.
- [ ] **Step 5:** Commit `docs: 1단계-3b 스키마·실기기 항목·배포 체크리스트`.
