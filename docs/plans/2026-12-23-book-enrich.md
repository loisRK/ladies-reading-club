# 책 정보 자동 수집 + 장르 태그 + 완독 딱지 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ISBN 있는 책의 장르(KDC)·쪽수·키워드를 뒤에서 자동으로 채우고, 책 상세에 장르 칩과 "모두 완독" 딱지를 보여 준다.

**Architecture:** books에 ISBN이 생기면 DB 트리거가 pg_net으로 새 Edge Function `enrich-book`을 부른다(알림 발송 0012와 같은 vault·비밀 헤더). 함수는 정보나루 상세·키워드와 국중도 서지를 동시에 받아 순수 함수로 합치고, service_role 전용 RPC로 빈 칸만 채운다. 하루 한 번 크론이 못 끝난 책을 다시 부른다. 웹은 `books.kdc_code`와 `kdc_classes`로 장르 이름을 계산한다.

**Tech Stack:** Postgres(pg_net, pg_cron, vault) + pgTAP, Deno Edge Functions + `deno test`, React 19 + TanStack Query + vitest.

**Spec:** `docs/superpowers/specs/2026-12-23-book-enrich-design.md`

## Global Constraints
- 브랜치 `feat/book-enrich`. main 직접 push 금지.
- 시크릿(정보나루 `DATA4LIBRARY_KEY`, 국중도 `NL_KEY`, `OUTBOX_SECRET`, service_role)은 코드·번들·저장소·fixture·로그·응답 본문에 절대 넣지 않음. 응답 원문은 `scrubSecrets`로 키를 지운 뒤에만 저장. fixture 저장 전 키 문자열이 없는지 확인.
- 수집은 **빈 칸만 채움**: `kdc_code`·`page_count`는 null일 때만. 제목·저자·출판사·표지·ISBN은 절대 안 건드림.
- vault 값은 바꾸지 않음. 함수 주소 = `regexp_replace(outbox_function_url, '/send-push$', '/enrich-book')`, 결과가 `/enrich-book`으로 안 끝나면 조용히 건너뜀.
- 재시도: 하루 한 번 `'30 3 * * *'`(UTC), 대상 = ISBN 있음·`enriched_at` null·ARCHIVED 아님·`enrich_attempts < 30`·`enrich_tried_at`이 null이거나 20시간 넘음.
- 완료(`enriched_at = now()`)는 KDC를 얻었을 때만.
- 키워드 최대 10개(가중치 내림차순). 쪽수는 1~5000만.
- events에 남기지 않음.
- 화면 문자열은 i18n 키(ko/en 둘 다). 색·간격은 tokens만. `any` 금지. 시드·테스트에는 가상 닉네임(보리·모모·두부·콩이·밤톨)만.
- 개발 용어 화면 노출 금지.

## Review Focus
1. **신간(정보나루 없음, 국중도 KDC 빈칸·PAGE만)** → 쪽수만 저장, `enriched_at` null 유지(재시도 대상) — Task 2·3 테스트.
2. **이미 값이 있는 책(주인이 고쳤거나 이전 수집)** → `save`가 기존 `kdc_code`·`page_count`·제목 등을 안 바꿈 — Task 1 테스트.
3. **외부 API 하나가 오류 JSON(200 + 오류 본문)** → 그쪽만 실패로 치고 나머지로 저장 — Task 3 테스트.
4. **같은 책이 트리거와 크론으로 거의 동시에 두 번 불림** → 30초 안 재잡기 거부로 한 번만 — Task 1 테스트.
5. **이상한 KDC 값("null", "", "8XX", "813.7 ")** → 무시하거나 trim 후 사용, 화면에 칩 안 생김 — Task 2·4 테스트.

---

### Task 1: DB — 칼럼·트리거·claim/save/fail·재시도 크론 (마이그레이션 0024)

**Files:**
- Create: `supabase/migrations/20261223000005_0024_book_enrich.sql`
- Create: `supabase/tests/phase1_book_enrich.test.sql`
- Modify: `docs/db-schema.md` (books 칼럼, 함수 표, 9장 흐름)
- Modify: `apps/web/src/lib/database.types.ts` (`supabase gen types typescript --local`)

**Interfaces:**
- Produces (service_role만 실행 가능, authenticated·anon 불가):
  - `books.enrich_attempts smallint not null default 0`, `books.enrich_tried_at timestamptz`, `books.enrich_last_error text`
  - `public._dispatch_enrich(p_book_id bigint) returns void` — vault `outbox_function_url`·`outbox_secret`·`outbox_auth` 읽기, 위 주소 규칙, `net.http_post(url, body := {"bookId": id}, headers := Content-Type / Authorization 'Bearer '||auth / x-outbox-secret)`. 값이 하나라도 없으면 return.
  - 트리거 `books_enrich_dispatch` after insert or update of isbn on books → `_books_enrich_dispatch()`: `new.isbn is not null and new.status <> 'ARCHIVED' and new.enriched_at is null and (TG_OP = 'INSERT' or old.isbn is null)`이면 dispatch. 예외는 `raise warning`만(원래 트랜잭션 유지).
  - `public.claim_book_enrichment(p_book_id bigint) returns text` — 조건부 UPDATE(`enrich_attempts + 1`, `enrich_tried_at = now()`) where ISBN 있음·enriched_at null·ARCHIVED 아님·attempts < 30·(tried_at null or < now() - 30 seconds), returning isbn. 못 잡으면 null.
  - `public.save_book_enrichment(p_book_id bigint, p_kdc text, p_page_count int, p_keywords jsonb, p_raw jsonb, p_source text) returns void` — `p_keywords` = `[{"word": text, "weight": number}]`. 규칙: `kdc_code = coalesce(kdc_code, p_kdc)`, `page_count = coalesce(page_count, p_page_count)`, `metadata_raw = p_raw`, `metadata_source = coalesce(p_source, metadata_source)`, `enrich_last_error = null`, `enriched_at = case when coalesce(kdc_code, p_kdc) is not null then now() end`(이미 있으면 유지). 저장된 kdc로 `book_genres` depth 1(첫 글자)·depth 2(앞 두 글자, 세 자리 이상일 때만)를 `kdc_classes` 이름으로 upsert(이름표에 없으면 건너뜀). `book_keywords(source='library')` upsert(weight 갱신), member 행은 안 건드림.
  - `public.fail_book_enrichment(p_book_id bigint, p_error text) returns void` — `enrich_last_error = left(p_error, 200)`.
  - `public.retry_book_enrichment() returns int` — 재시도 대상 각각 `_dispatch_enrich`, 보낸 수 반환. cron `'book-enrich-retry'`, `'30 3 * * *'`.

- [ ] **Step 1: pgTAP 테스트 작성** — `phase1_book_enrich.test.sql`. 기존 `phase1_outbox_dispatch.test.sql`처럼 테스트 안에서 vault에 가짜 값(`http://x.test/functions/v1/send-push` 등) 넣고 `net.http_request_queue`로 확인. 시드 책·멤버(보리·모모) 사용. 최소 단언:
  - INSERT(ISBN 있음) → 큐 1건, url `http://x.test/functions/v1/enrich-book`, body `{"bookId": <id>}`, 헤더 x-outbox-secret 일치
  - INSERT(ISBN null) → 0건 / UPDATE isbn null→값 → 1건 / UPDATE title만 → 0건 / ARCHIVED 책 UPDATE isbn → 0건
  - vault url이 `/send-push`로 안 끝나면 0건
  - claim: 첫 호출 ISBN 반환·attempts 1 / 바로 다시 → null / tried_at을 1분 전으로 → 다시 잡힘 / attempts 30 → null / enriched_at 있음 → null
  - save(kdc '813.7', 320, 키워드 12개 중 3개, raw, 'library') → kdc_code '813.7', page_count 320, enriched_at not null, book_genres depth1 code '8'·depth2 code '81'와 이름이 kdc_classes와 같음, book_keywords library 3행
  - save(kdc null, page 420) → page_count 420, enriched_at null
  - 기존 kdc_code '911'·page_count 100인 책에 save('813.7', 320) → 그대로 '911'·100, title·cover_url 안 바뀜
  - member 키워드 행 있는 책에 save → member 행 남아 있음
  - save('8')(한 자리) → book_genres는 depth 1('8')만, depth 2 없음
  - retry: 대상 2권(attempts 0, tried_at null / tried_at 21시간 전), 비대상(tried 1시간 전, attempts 30, enriched, ARCHIVED, isbn null) → 반환 2, 큐 2건
  - `set local role authenticated` 후 claim/save/fail/retry 실행 → 권한 오류(`throws_ok` 42501)
  - cron.job에 `book-enrich-retry` 스케줄 `30 3 * * *`

- [ ] **Step 2: 실패 확인** — `supabase db reset && supabase test db` → 새 파일 FAIL(함수 없음).
- [ ] **Step 3: 마이그레이션 작성** — 위 Interfaces 그대로. `security definer set search_path = ''`, revoke from public/anon/authenticated, grant to service_role(트리거 함수·`_dispatch_enrich`는 grant 없음).
- [ ] **Step 4: 통과 확인** — `supabase db reset && supabase test db` → `Result: PASS`. `supabase gen types typescript --local > apps/web/src/lib/database.types.ts`, `cd apps/web && npm run typecheck` 통과.
- [ ] **Step 5: db-schema.md 갱신** 후 커밋 `feat(db): 책 정보 자동 수집 트리거·저장 함수·재시도 크론 (0024)`.

### Task 2: Deno — 응답 합치기 순수 함수 + 실제 응답 fixture

**Files:**
- Create: `supabase/functions/_shared/enrich-merge.ts`, `supabase/functions/_shared/enrich-merge.test.ts`
- Create: `supabase/functions/_shared/fixtures/real-d4l-detail-<영문 약칭>.json`, `real-d4l-keywords-<약칭>.json`, `real-nl-isbn-<약칭>.json` (실제 호출, 키 제거)
- Modify: `supabase/functions/_shared/fixtures/README.md` (언제·무엇·키 제거 기록)
- Modify (필요할 때만): `supabase/functions/_shared/library-normalize.ts` — 실제 응답 구조가 가정과 다르면 `normalizeDetail`·`normalizeKeywords`를 고치고 기존 테스트도 맞춤

**Interfaces:**
- Consumes: `NormalizedBook`, `normalizeDetail`, `normalizeKeywords`, `normalizeNl`, `parsePageCount` (`library-normalize.ts`)
- Produces:
  - `export function normalizeKdc(v: string | null | undefined): string | null` — trim 후 `/^\d{1,3}(\.\d+)?$/`만, 아니면 null
  - `export type Enrichment = { kdc: string | null; source: 'library' | 'nl' | null; pageCount: number | null; keywords: { word: string; weight: number }[] }`
  - `export function mergeEnrichment(i: { d4l: NormalizedBook | null; keywords: { word: string; weight: number }[] | null; nl: NormalizedBook | null }): Enrichment`

- [ ] **Step 1: 실제 응답 받기** — `supabase/functions/.env.local`의 키로(값 출력 금지) 정보나루 `srchDtlList`(isbn13, loaninfoYN=N)·`keywordList`(isbn13, additionalYN=N)와 국중도 서지(isbn)를 **정보나루에 있는, 나온 지 1년 넘은 책 1권(예: 『데미안』 9788937460449)** 에 대해 호출해 저장. `scrubSecrets` 후 저장하고 `grep`으로 두 키 값이 어느 파일에도 없음을 확인(값 자체를 출력하지 말고 `grep -c`).
- [ ] **Step 2: 테스트 작성** (`enrich-merge.test.ts`):
  - `normalizeKdc`: `'813.7'→'813.7'`, `' 813.7 '→'813.7'`, `'853'→'853'`, `''→null`, `'null'→null`, `'8XX'→null`, `undefined→null`
  - 정보나루 kdc 있으면 그것(source 'library'), 없으면 국중도(source 'nl'), 둘 다 없으면 `kdc: null, source: null`
  - 쪽수: 국중도 `'xii, 320 p.'` fixture → 320 / 0·6000 → null / 정보나루 pageCount가 있으면 그것 우선
  - 키워드 12개 → 가중치 내림차순 10개, 같은 단어 중복은 큰 가중치 하나
  - 실제 fixture 3개를 각 normalize에 넣고 합친 결과의 kdc가 숫자 형식이고 키워드가 1개 이상
  - 신간 fixture `real-nl-title-new.json` 첫 문서(KDC 빈칸, PAGE '420') + d4l null → `{ kdc: null, source: null, pageCount: 420 }`
- [ ] **Step 3: 실패 확인** — `npm run test:functions` (루트) → enrich-merge FAIL.
- [ ] **Step 4: 구현** → **Step 5: 통과 확인** (`npm run test:functions` 전부 PASS) → **Step 6: 커밋** `feat(functions): 책 정보 합치기 + 실제 응답 fixture`.

### Task 3: Deno — `enrich-book` 함수

**Files:**
- Create: `supabase/functions/_shared/fetch-json.ts` — `book-search/index.ts`의 `getJson`과 `Fetched`를 옮김(동작 그대로, 8초 시간 제한), book-search는 import로 바꿈
- Create: `supabase/functions/_shared/enrich-run.ts`, `supabase/functions/_shared/enrich-run.test.ts`
- Create: `supabase/functions/enrich-book/index.ts`

**Interfaces:**
- Consumes: Task 2 `mergeEnrichment`; `isbn10to13`(`book-search-request.ts`); `detectUpstreamError`, `detectNlError`, `normalizeDetail`, `normalizeKeywords`, `normalizeNl`, `scrubSecrets`; `secretMatches`(`outbox.ts`); `json`(`http.ts`)
- Produces:
  - `export type Fetched = { ok: true; raw: unknown } | { ok: false; detail: string }`, `export async function getJson(url: URL): Promise<Fetched>`
  - `export type EnrichDeps = { claim(id: number): Promise<string | null>; d4lDetail(isbn13: string): Promise<Fetched>; d4lKeywords(isbn13: string): Promise<Fetched>; nl(isbn: string): Promise<Fetched>; save(a: { id: number; kdc: string | null; pageCount: number | null; keywords: { word: string; weight: number }[]; raw: Record<string, unknown>; source: 'library' | 'nl' | null }): Promise<void>; fail(id: number, error: string): Promise<void> }`
  - `export async function runEnrichment(id: number, deps: EnrichDeps): Promise<'skipped' | 'saved' | 'failed'>`
  - 함수 HTTP: `POST` 본문 `{ bookId: 양의 정수 }`. 헤더 `x-outbox-secret` 틀리면 401 `{error:'unauthorized'}`. 본문 이상 400. 키·env 없음 500 `{error:'server_misconfigured'}`. 결과 200 `{ result }`. RPC는 service_role 클라이언트(`claim_book_enrichment`, `save_book_enrichment`, `fail_book_enrichment`).

- [ ] **Step 1: 테스트 작성** (`enrich-run.test.ts`, 가짜 deps):
  - claim이 null → `'skipped'`, 외부 호출 0회
  - ISBN-10 `'8936434268'`이면 d4l 두 호출엔 13자리, nl엔 원래 값
  - 셋 다 성공(Task 2 실제 fixture) → `'saved'`, save 1회, `raw`에 `d4l_detail`·`d4l_keywords`·`nl` 키, raw 직렬화에 `authKey`·`cert_key` 문자열 없음
  - d4l 상세가 `{ok:true}`지만 오류 본문(`data4library-error.json`) → 그쪽은 실패로 치고 nl로 저장, source 'nl'
  - 셋 다 실패 → `'failed'`, save 0회, fail 1회, 오류 문자열이 `d4l:http_500,kw:timeout,nl:network` 형식(키·URL 없음)
  - 신간: d4l 빈 결과(`real-d4l-empty.json`) + nl 신간 → save에 kdc null·pageCount 420
- [ ] **Step 2: 실패 확인** — `npm run test:functions` → FAIL.
- [ ] **Step 3: `fetch-json.ts` 추출 + `runEnrichment` 구현 + `enrich-book/index.ts`**. 세 외부 호출은 `Promise.all`. book-search 테스트가 그대로 통과해야 함.
- [ ] **Step 4: 통과 확인** — `npm run test:functions` 전부 PASS, `deno check supabase/functions/enrich-book/index.ts supabase/functions/book-search/index.ts` 통과.
- [ ] **Step 5: 로컬 끝까지 확인** — `supabase functions serve --env-file supabase/functions/.env.local`(백그라운드) 상태에서 로컬 vault에 로컬 주소를 넣고 ISBN 있는 시드 책을 하나 등록(또는 `select public._dispatch_enrich(id)`) → 몇 초 뒤 그 책의 `kdc_code`·`page_count`·`book_genres`가 채워졌는지 확인. 서버는 끝나면 그 프로세스만 종료.
- [ ] **Step 6: 커밋** `feat(functions): enrich-book — 정보나루·국중도에서 장르·쪽수·키워드 수집`.

### Task 4: 웹 — 장르 칩 + 완독 딱지

**Files:**
- Create: `apps/web/src/domain/genre.ts`, `apps/web/src/domain/genre.test.ts`
- Create: `apps/web/src/domain/completion.ts`, `apps/web/src/domain/completion.test.ts`
- Create: `apps/web/src/lib/kdc.ts`
- Modify: `apps/web/src/domain/library.ts` (`LibraryBook.kdcCode: string | null` ← `b.kdc_code`)
- Modify: `apps/web/src/lib/queries.ts` (`qk.kdc = ['kdc']`, `useKdcClasses()` staleTime Infinity)
- Modify: `apps/web/src/pages/BookDetail.tsx`, `apps/web/src/pages/BookDetail.test.tsx`
- Modify: `apps/web/src/i18n/ko.ts`, `apps/web/src/i18n/en.ts`

**Interfaces:**
- Produces:
  - `export type KdcNames = Map<string, { ko: string; en: string }>`
  - `export function genreTags(kdc: string | null, names: KdcNames, locale: Locale): string[]` — 같은 regex로 검사, 류(첫 글자)·강(앞 두 글자, 세 자리 이상일 때) 중 이름표에 있는 것만 순서대로
  - `export function everyoneRead(readers: Record<MemberId, ReadVia>, activeMemberIds: MemberId[]): boolean` — 멤버 2명 미만이면 false
  - `export async function fetchKdcClasses(): Promise<KdcNames>` (`kdc_classes` select code, name_ko, name_en)
  - i18n: `book.genre` ko `'장르'` / en `'Genre'` (칩 목록 aria-label), `book.everyoneRead` ko `'🏅 모두 완독'` / en `"🏅 Everyone's read it"`

- [ ] **Step 1: 테스트 작성**
  - `genre.test.ts`: `'813.7'`→ko `['문학','한국문학']`, en `['Literature', …]`(이름표 값과 같게) / `'8'`→`['문학']` / `null`·`''`·`'null'`·`'8XX'`→`[]` / 이름표에 없는 강이면 류만
  - `completion.test.ts`: 3명 전원 CIRCULATION→true / 한 명 빠짐→false / 한 명 SEPARATE 포함 전원→true / 멤버 1명→false / readers에 비활성 멤버만 더 있어도 활성 전원 기준
  - `BookDetail.test.tsx`: kdc '813.7'이면 `getByRole('list', { name: t('book.genre') })` 안에 '문학'·'한국문학' / kdc null이면 그 목록 없음 / 전원 읽음이면 `t('book.everyoneRead')` 보임, 한 명 빠지면 없음 (`fetchKdcClasses`는 mock)
- [ ] **Step 2: 실패 확인** — `cd apps/web && npx vitest run src/domain/genre.test.ts src/domain/completion.test.ts src/pages/BookDetail.test.tsx` → FAIL.
- [ ] **Step 3: 구현** — 칩은 `<ul aria-label={t('book.genre')}>`, 제목 아래 저자 줄 다음에 가운데 정렬, 칩 `rounded-pill bg-indigo px-3 py-1 text-xs font-bold text-ink-2`. 딱지는 제목 위(표지 아래)에 `rounded-pill bg-green px-3 py-1 text-xs font-extrabold text-ink-dark`. 장르 이름표 로딩 전·실패 시 칩 없음(오류 안 보임).
- [ ] **Step 4: 통과 확인** — `cd apps/web && npm test && npm run typecheck && npm run lint && npm run build` 전부 통과.
- [ ] **Step 5: 커밋** `feat(web): 책 상세 장르 칩·모두 완독 딱지`.

### Task 5: 배포 문서

**Files:**
- Create: `docs/deploy/2026-12-23-book-enrich.md`

- [ ] **Step 1: 작성** — 순서·명령·확인 쿼리(Lois 확인 후 실행):
  1. `supabase functions deploy enrich-book --yes` (env: `DATA4LIBRARY_KEY`·`NL_KEY`·`OUTBOX_SECRET`은 이미 있음 — `supabase secrets list`로 이름만 확인)
  2. `supabase db push --linked --dry-run` → 0024만 → `--yes`
  3. 기존 책 채우기: `supabase db query --remote --yes "select public.retry_book_enrichment()"` → 1분 뒤 `select count(*) total, count(kdc_code), count(page_count), count(enriched_at) from public.books where status <> 'ARCHIVED'`와 `select count(*) from public.book_genres`
  4. 웹 PR merge → 배포 확인
  - 되돌리기: 크론 `select cron.unschedule('book-enrich-retry')`, 트리거 `drop trigger books_enrich_dispatch on public.books`.
- [ ] **Step 2: 커밋** `docs: 책 정보 자동 수집 배포 순서`.
