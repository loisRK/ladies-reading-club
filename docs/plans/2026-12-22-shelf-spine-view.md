# 책등 보기 (모임 책장·내 책장) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 책장 탭에 📖 표지 보기 ↔ 📚 책등 보기 아이콘 토글을 넣고, "나" 화면 맨 위에 내가 다 읽은 책을 같은 책등 모양으로 꽂은 "내 책장"을 만든다.

**Architecture:** 책등 계산(두께·높이·대체 색·제목 글씨 크기·순서·내 책장 목록과 권수)은 `domain/spine.ts` 순수 함수. 화면은 `BookSpine`(한 권) + `SpineShelf`(가로 스크롤 나무 선반) 컴포넌트를 책장 탭과 "나" 화면이 같이 쓴다. 데이터는 지금 받아 오는 `Library`만 사용 (새 DB·RPC·함수 없음). `LibraryBook`에 `pageCount`만 추가.

**Tech Stack:** React 19 + TS strict + Tailwind(토큰), vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-22-shelf-spine-view-design.md`

## Global Constraints
- 화면 문구는 전부 i18n 키, ko/en 둘 다. 개발 용어 금지.
- 색은 `tokens.css` 변수 → `index.css`의 `--color-*` 연결로만. 컴포넌트에 임의 hex 금지.
- 375px 기준, 터치 영역 44px 이상 — 단 책등 링크는 예외: 너비가 두께(최소 18px, 내 책장 14px)지만 높이가 150px 이상이라 세로로 충분히 큼 (제 판단, 실기기 S1에서 잘못 눌림 확인). 가로 스크롤은 선반 안에서만 (페이지 전체가 옆으로 움직이면 안 됨).
- TypeScript `any` 금지. DB·RPC·Edge Function 변경 없음.
- 제목은 **항상 한 줄** (`white-space: nowrap`), 글씨 9~14px, 9px로도 넘치면 끝을 `…`로.
- 책등 두께 `clamp(18, round(pageCount / 12), 44)`px, 쪽수 없으면 26px. 높이 200~232px 중 책마다 고정. 내 책장은 같은 계산 × 0.75.
- 표지 그림은 `background-size: auto 100%; background-position: left center` (왼쪽 끝).
- 책등 보기 순서: `createdAt` 오름차순 (표지 보기는 지금 그대로 최신순). 내 책장: 내 `finishedAt` 오름차순.
- "올해"는 **Asia/Seoul** 기준.
- 보기 저장: `localStorage` 키 `shelf.view`, 값 `'cover' | 'spine'`, 그 외·오류면 `'cover'`.
- 모임에서 뺀(ARCHIVED) 책은 어디에도 안 나옴 (`fetchLibrary`가 이미 뺌, 건드리지 않음).
- 토글 아이콘은 Lois가 준 PNG 두 개: `apps/web/public/icons/view-cover.png`(펼친 책), `apps/web/public/icons/view-spine.png`(책 여러 권). **색이 있는 그림이라 그대로 `<img>`로 쓴다** (마스크로 칠하면 펼친 책이 덩어리로 뭉개짐). 고른 쪽은 `bg-indigo-2` 바탕 + `ring-2 ring-primary`, 안 고른 쪽은 `opacity-50`.
- 아이콘 출처는 "나" 화면 맨 아래에 작은 글씨로 표시 (Lois 확정, Flaticon 무료 이용 조건). 작가 이름은 `apps/web/src/lib/credits.ts`의 상수 한 곳에만 둔다.

## Review Focus
1. **아주 긴 제목 + 가장 얇은 책등(18px)** → 한 줄, 9px, 끝이 `…`. 두 줄로 꺾이거나 책등 밖으로 나가면 실패. (Task 1 테스트)
2. **영어 제목** (`The Remains of the Day`) → 한글보다 좁게 계산돼 불필요하게 작아지지 않음. (Task 1 테스트)
3. **표지 주소가 있는데 그림이 안 열림** → 투명 책등이 아니라 단색 책등 + 제목. (Task 3 테스트)
4. **책이 1권/0권** → 선반이 깨지지 않음, 0권이면 빈 선반 + 안내. (Task 3·5 테스트)
5. **12월 31일 밤 11시(서울) 완독** → 올해 권수에 들어감 (UTC로는 다음 날이 아님에 주의: UTC 14:00 = 서울 23:00). 1월 1일 0시 30분 서울 완독(UTC 전날 15:30)은 새해로 셈. (Task 1 테스트)

---

### Task 1: 책등 계산 (순수 함수) + `LibraryBook.pageCount`

**Files:**
- Create: `apps/web/src/domain/spine.ts`, `apps/web/src/domain/spine.test.ts`
- Modify: `apps/web/src/domain/library.ts` (`LibraryBook`에 `pageCount: number | null`, `buildLibrary`에서 `b.page_count`), `apps/web/src/domain/library.test.ts`
- Modify: `LibraryBook`을 직접 만드는 테스트 고정값들 (`npm run typecheck`가 알려 주는 곳 전부, 예: `domain/shelf.test.ts`, `domain/home.test.ts`, `domain/journey.test.ts`) — `pageCount: null` 추가만.

**Interfaces:**
- Produces (`domain/spine.ts`):
  - `spineThickness(pageCount: number | null): number`
  - `spineHeight(book: { id: number; isbn: string | null }): number` — 200~232 정수, 같은 입력이면 항상 같은 값 (ISBN 있으면 ISBN 문자열 해시, 없으면 id)
  - `SPINE_COLORS = 5` 와 `spineColorIndex(id: number): number` — 0..4
  - `spineTitle(title: string, length: number, thickness: number): { text: string; fontPx: number }` — `length`는 제목이 들어갈 세로 길이(px), `thickness`는 책등 두께(px)
  - `clubSpineOrder(books: LibraryBook[]): LibraryBook[]` — 새 배열, createdAt 오름차순
  - `myShelf(books: LibraryBook[], me: MemberId, now?: Date): { books: LibraryBook[]; thisYear: number; total: number }`
- Produces (`domain/library.ts`): `LibraryBook.pageCount: number | null`

- [ ] **Step 1: 실패하는 테스트 작성** (`spine.test.ts`)

```ts
describe('spineThickness', () => {
  it('쪽수/12를 18~44로 자른다', () => {
    expect(spineThickness(120)).toBe(18)   // 10 → 18
    expect(spineThickness(320)).toBe(27)
    expect(spineThickness(900)).toBe(44)   // 75 → 44
  })
  it('쪽수를 모르면 26', () => {
    expect(spineThickness(null)).toBe(26)
    expect(spineThickness(0)).toBe(26)
  })
})
describe('spineHeight', () => {
  it('200~232 정수, 같은 책은 늘 같은 높이', () => {
    const a = spineHeight({ id: 1, isbn: '9788937460449' })
    expect(a).toBe(spineHeight({ id: 99, isbn: '9788937460449' }))  // ISBN이 같으면 같음
    for (let id = 1; id <= 50; id++) {
      const h = spineHeight({ id, isbn: null })
      expect(Number.isInteger(h) && h >= 200 && h <= 232).toBe(true)
    }
  })
  it('책마다 다르게 나온다 (50권 중 높이가 5가지 이상)', () => {
    const hs = new Set(Array.from({ length: 50 }, (_, i) => spineHeight({ id: i + 1, isbn: null })))
    expect(hs.size).toBeGreaterThanOrEqual(5)
  })
})
describe('spineColorIndex', () => {
  it('0~4, 같은 id는 같은 색', () => {
    expect(spineColorIndex(7)).toBe(spineColorIndex(7))
    for (let id = 1; id <= 20; id++) expect(spineColorIndex(id)).toBeGreaterThanOrEqual(0), expect(spineColorIndex(id)).toBeLessThan(5)
  })
})
describe('spineTitle', () => {
  it('짧은 제목은 14px 그대로', () => {
    expect(spineTitle('궤도', 200, 30)).toEqual({ text: '궤도', fontPx: 14 })
  })
  it('두께가 얇으면 두께-6 이 상한', () => {
    expect(spineTitle('궤도', 200, 18).fontPx).toBe(12)
  })
  it('길면 들어갈 만큼 줄인다 (한 줄)', () => {
    const r = spineTitle('나미야 잡화점의 기적', 160, 30)
    expect(r.text).toBe('나미야 잡화점의 기적')
    expect(r.fontPx).toBeGreaterThanOrEqual(9)
    expect(r.fontPx).toBeLessThan(14)
  })
  it('9px로도 안 들어가면 9px + 끝을 …', () => {
    const r = spineTitle('아주 아주 아주 아주 아주 아주 아주 긴 제목입니다 정말로', 180, 18)
    expect(r.fontPx).toBe(9)
    expect(r.text.endsWith('…')).toBe(true)
    expect(r.text.length).toBeLessThan(30)
  })
  it('영어는 한글보다 좁게 친다', () => {
    const en = spineTitle('The Remains of the Day', 200, 30).fontPx
    const ko = spineTitle('가나다라마바사아자차카타파하가나다라마바사아', 200, 30).fontPx
    expect(en).toBeGreaterThan(ko)
  })
})
describe('clubSpineOrder', () => {
  it('오래된 책이 왼쪽, 원본 배열은 그대로', () => { /* createdAt 3권, 입력은 최신순 → 결과 오름차순, 입력 순서 불변 */ })
})
describe('myShelf', () => {
  const now = new Date('2026-12-22T03:00:00Z')
  it('내 읽은 기록이 있는 책만, 내 finishedAt 오름차순', () => { /* 보리 읽음 2권(날짜 역순 입력), 모모만 읽은 1권 → 보리 2권 오름차순 */ })
  it('올해/모두 권수는 서울 기준', () => {
    // 2026-12-31T14:00:00Z(서울 12/31 23:00) → 2026년, 2025-12-31T15:30:00Z(서울 2026-01-01 00:30) → 2026년,
    // 2025-12-31T14:00:00Z(서울 2025-12-31 23:00) → 2025년
    // now = 2026-12-22 → thisYear 2, total 3
  })
  it('읽은 책이 없으면 0/0, 빈 배열', () => {})
})
```
(`myShelf`·`clubSpineOrder` 고정값은 `shelf.test.ts`의 `mk`처럼 `LibraryBook`을 만들어 `reads`/`createdAt`만 채운다. 위 주석의 값과 기대 결과를 그대로 assertion으로.)

- [ ] **Step 2: 실패 확인** — `cd apps/web && npx vitest run src/domain/spine.test.ts` → "Failed to resolve import ./spine"

- [ ] **Step 3: 구현**
  - `spineTitle` 계산법 (글자 폭 근사, 측정 없음): 글자 단위 = 한글·한자·가나 1, 공백 0.35, 그 외 0.6. `fit = floor(length / units)`. `fontPx = clamp(min(14, thickness - 6, fit), 9, 14)`. `units * 9 > length` 이면 9px로 `…`(1단위) 포함해 들어갈 때까지 앞에서부터 잘라 붙인다.
  - `myShelf`의 서울 연도: `seoulToday(d).slice(0, 4)` (`lib/date.ts`) — 도메인에서 써도 되는 순수 함수.
  - `spineHeight`: 문자열 해시(예: 각 글자 코드 누적 `h = (h * 31 + c) >>> 0`) `% 33 + 200`.
  - `library.ts`: `pageCount: b.page_count`.

- [ ] **Step 4: 통과 확인** — `npx vitest run src/domain && npm run typecheck` → 모두 PASS, 타입 오류 0 (고정값에 `pageCount: null` 추가 후)

- [ ] **Step 5: 커밋** — `feat(web): 책등 계산(두께·높이·제목 글씨·순서·내 책장) 순수 함수`

---

### Task 2: 색 토큰·토글 아이콘·보기 기억

**Files:**
- Modify: `apps/web/src/styles/tokens.css`, `apps/web/src/index.css`
- Add: `apps/web/public/icons/view-cover.png`, `apps/web/public/icons/view-spine.png` (이미 넣어 둠, untracked — 이 작업에서 커밋)
- Create: `apps/web/src/lib/shelfView.ts`, `apps/web/src/lib/shelfView.test.ts`
- Create: `apps/web/src/components/ViewToggle.tsx`, `apps/web/src/components/ViewToggle.test.tsx`
- Modify: `apps/web/src/i18n/ko.ts`, `apps/web/src/i18n/en.ts`

**Interfaces:**
- Produces: `type ShelfView = 'cover' | 'spine'`; `readShelfView(): ShelfView`; `saveShelfView(v: ShelfView): void` (`lib/shelfView.ts`, 저장소 오류는 삼킴)
- Produces: `<ViewToggle value={ShelfView} onChange={(v: ShelfView) => void} />`
- Produces: Tailwind 색 `bg-shelf-wood`, `bg-shelf-wood-dark`, `bg-spine-0` … `bg-spine-4`
- Produces i18n 키: `shelf.view.label`, `shelf.view.cover`, `shelf.view.spine`, `shelf.count`, `me.shelf.title`, `me.shelf.count`, `me.shelf.empty`, `me.credits`

**토큰 값 (tokens.css에 추가, 시안 색):**
`--shelf-wood:#6b4a2e; --shelf-wood-dark:#4a321e; --spine-0:#2d4f86; --spine-1:#7d2a4a; --spine-2:#3b5d3a; --spine-3:#4a3a6e; --spine-4:#7a4b2c;`

**문구:**
| 키 | ko | en |
|---|---|---|
| shelf.view.label | 책장 보기 방식 | Shelf view |
| shelf.view.cover | 표지로 보기 | Show covers |
| shelf.view.spine | 책등으로 보기 | Show spines |
| shelf.count | 모임 책 · 모두 {n}권 | Club books · {n} in all |
| me.shelf.title | 내 책장 | My shelf |
| me.shelf.count | 올해 {year}권 · 모두 {total}권 | {year} this year · {total} in all |
| me.shelf.empty | 아직 다 읽은 책이 없어요 | You haven't finished a book yet |
| me.credits | 아이콘: {authors} · Flaticon | Icons: {authors} · Flaticon |

- [ ] **Step 1: 실패하는 테스트**
  - `shelfView.test.ts`: 저장값 없음 → `'cover'`; `saveShelfView('spine')` 후 `'spine'`; 저장값 `'grid'` → `'cover'`; `localStorage.getItem`이 throw → `'cover'`; `setItem`이 throw해도 `saveShelfView`는 throw 안 함.
  - `ViewToggle.test.tsx`: `radiogroup` 이름 "책장 보기 방식", 안에 `radio` 2개 "표지로 보기"/"책등으로 보기"; `value='spine'`이면 책등 쪽 `aria-checked="true"`; 다른 쪽을 누르면 `onChange('cover')`; 각 버튼 클래스에 `min-h-11`과 `min-w-11`.
- [ ] **Step 2: 실패 확인** — `npx vitest run src/lib/shelfView.test.ts src/components/ViewToggle.test.tsx`
- [ ] **Step 3: 구현** — 아이콘은 `<img src="/icons/view-cover.png" alt="" className="size-6" />` (이름은 버튼의 `aria-label`). 고른 쪽 `bg-indigo-2 ring-2 ring-primary`, 안 고른 쪽 `opacity-50`, 바깥 `rounded-sm bg-indigo p-0.5`. `index.css`에 `--color-shelf-wood: var(--shelf-wood)` 등 연결. i18n ko/en 둘 다.
- [ ] **Step 4: 통과 확인** — 위 테스트 + `npx vitest run src/i18n` PASS
- [ ] **Step 5: 커밋** — `feat(web): 책장 보기 토글(아이콘)·책등 색 토큰·보기 기억`

---

### Task 3: `BookSpine` · `SpineShelf` 컴포넌트

**Files:**
- Create: `apps/web/src/components/BookSpine.tsx`, `apps/web/src/components/BookSpine.test.tsx`
- Create: `apps/web/src/components/SpineShelf.tsx`, `apps/web/src/components/SpineShelf.test.tsx`

**Interfaces:**
- Consumes: Task 1 `spineThickness`, `spineHeight`, `spineColorIndex`, `spineTitle`; Task 2 색 클래스
- Produces: `<BookSpine book={LibraryBook} scale?={number} />` (기본 1, 내 책장 0.75) — `Link to={/books/${id}}`, `aria-label` = 제목
- Produces: `<SpineShelf books={LibraryBook[]} scale?={number} empty?={ReactNode} />` — 받은 순서 그대로 왼→오, 나무 선반 띠, 가로 스크롤

- [ ] **Step 1: 실패하는 테스트**
  - BookSpine: 링크 이름 = 제목, `href="/books/7"`; 링크 너비 style = `spineThickness(320)`px, 높이 = `spineHeight(...)`px; `scale=0.75`면 둘 다 ×0.75 반올림; 제목 요소 style `whiteSpace: 'nowrap'`, `writingMode: 'vertical-rl'`, `fontSize` = `spineTitle(...)`의 값 (length = 높이 − 16); `coverUrl` 있으면 배경 그림 style에 그 주소 + `left center`; 숨긴 `<img>`에 `fireEvent.error` → 배경 그림 사라지고 `bg-spine-N` 클래스; `coverUrl: null` → 처음부터 단색.
  - SpineShelf: 책 3권 → 링크 3개가 받은 순서대로; 0권 + `empty` → 그 안내 문구와 선반 띠(`data-testid="shelf-board"`); 스크롤 영역(`data-testid="spine-scroll"`)이 `overflow-x-auto`; 처음 그릴 때 `scrollLeft`를 `scrollWidth`로 설정 (jsdom: `Object.defineProperty(el, 'scrollWidth', { value: 500 })` 후 rerender로 책 목록 변경 → `scrollLeft === 500`).
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현** — 오른쪽 끝 스크롤은 `useLayoutEffect`, 의존값은 책 id 목록 문자열. 그림자·어두운 그라데이션은 시안(`spine-cover-v2.html`)처럼, 색은 `bg-black/…` 등 토큰 기반 Tailwind 투명도로. 선반 띠는 `bg-gradient-to-b from-shelf-wood to-shelf-wood-dark h-2.5`.
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** — `feat(web): 책등·나무 선반 컴포넌트`

---

### Task 4: 책장 탭에 토글·책등 보기

**Files:**
- Modify: `apps/web/src/pages/Shelf.tsx`, `apps/web/src/pages/Shelf.test.tsx`

**Interfaces:**
- Consumes: `readShelfView`/`saveShelfView`, `ViewToggle`, `SpineShelf`, `clubSpineOrder`

- [ ] **Step 1: 실패하는 테스트** (기존 테스트는 표지 보기 기본이라 그대로 통과해야 함, 각 테스트 전 `localStorage.clear()`)
  - 토글이 제목 줄 안(`[+ 책 등록]` 옆)에 있다.
  - 처음엔 표지 보기 (기존 카드).
  - 책등 아이콘을 누르면 카드 대신 책등 링크들, 순서는 오래된 책부터, "모임 책 · 모두 3권" 줄, 상태 배지 없음.
  - 필터 "내 책"을 누르면 책등과 권수 둘 다 줄어든다.
  - 검색해도 마찬가지.
  - 책등 보기를 고른 뒤 화면을 다시 그리면(언마운트 후 다시 렌더) 책등 보기로 시작.
  - 표지 보기에는 권수 줄이 없다.
  - 필터 결과 0권이면 두 보기 모두 기존 "조건에 맞는 책이 없어요".
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현** — `PageTitle`의 `action`을 `<div className="flex items-center gap-2"><ViewToggle …/><Link …/></div>`로. 375px에서 제목·토글·버튼이 한 줄에 들어가는지 확인(넘치면 `[+ 책 등록]` 글씨를 줄이지 말고 `gap`만 조정).
- [ ] **Step 4: 통과 확인** — `npx vitest run src/pages/Shelf.test.tsx`
- [ ] **Step 5: 커밋** — `feat(web): 책장 탭 표지/책등 보기 전환`

---

### Task 5: "나" 화면 맨 위 내 책장

**Files:**
- Create: `apps/web/src/components/MyShelf.tsx`
- Modify: `apps/web/src/pages/Me.tsx`, `apps/web/src/pages/Me.test.tsx`
- Create: `apps/web/src/lib/credits.ts` — `export const ICON_AUTHORS = '…'` (Lois가 알려 줄 작가 이름, 모르면 `'Flaticon'` 작가 칸만 비우지 말고 TODO 주석과 함께 임시값)

**Interfaces:**
- Consumes: `useLibrary`, `useMe`, `myShelf`, `SpineShelf` (scale 0.75)

- [ ] **Step 1: 실패하는 테스트** (`Me.test.tsx`에 `fetchLibrary` 모킹 추가 — `Shelf.test.tsx` 방식)
  - "내 책장" 구역이 제목 바로 아래, 이름 구역보다 위에 있다 (DOM 순서).
  - 내가 읽은 2권(완독일 역순으로 준비) → 책등 2개가 완독일 오름차순, "올해 2권 · 모두 2권" (`vi.setSystemTime`으로 날짜 고정).
  - 다른 사람만 읽은 책은 안 나온다.
  - 읽은 책 0권 → "아직 다 읽은 책이 없어요" + 빈 선반.
  - 책 목록을 못 불러오면 내 책장 구역만 조용히 빠지고 나머지(이름·알림·배송)는 그대로 보인다.
  - 맨 아래(로그아웃 버튼 다음)에 `me.credits` 문구가 있고, "Flaticon"은 `https://www.flaticon.com` 링크(새 창, `rel="noopener noreferrer"`), 글씨는 `text-xs text-ink-3`.
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현** — `MyShelf`는 `Section`과 같은 모양의 카드 안에 제목 줄(`내 책장` + 권수) + `SpineShelf`. 로딩 중엔 구역 높이만 잡아 두지 말고 그냥 안 그린다 (제 판단: 깜빡임보다 단순함).
- [ ] **Step 4: 통과 확인** — `npx vitest run src/pages/Me.test.tsx`
- [ ] **Step 5: 커밋** — `feat(web): 나 화면에 내 책장`

---

### Task 6: 실기기 확인표·전체 검증

**Files:**
- Modify: `docs/phase0-checklist.md` (표 S1~S4 추가)

- [ ] **Step 1: 확인표 추가**

| # | 확인 | 결과 |
|---|---|---|
| S1 | 책장 탭에서 책등 아이콘 → 나무 선반에 책등, 처음엔 오른쪽 끝(최근 책), 손가락으로 옆으로 밀림. 화면 전체는 옆으로 안 움직임 | |
| S2 | 앱을 닫았다 열어도 마지막 보기 유지. 아이콘 두 개가 선명하게 보이고 누르기 쉬움 | |
| S3 | 표지 왼쪽 끝이 책등에 보이고, 제목이 한 줄로 읽힘 (긴 제목·얇은 책 포함). 표지 없는 책은 단색 | |
| S4 | "나" 맨 위 내 책장: 내가 다 읽은 책만, 올해/모두 권수 맞음, 375px에서 안 잘림 | |

- [ ] **Step 2: 전체 검증** — `cd apps/web && npm test && npm run typecheck && npm run lint && npm run build` → 모두 통과. `grep -rE "#[0-9a-fA-F]{3,6}" src/components/BookSpine.tsx src/components/SpineShelf.tsx src/components/ViewToggle.tsx src/components/MyShelf.tsx` → 0건.
- [ ] **Step 3: 커밋** — `docs: 책등 보기 실기기 확인표 S1~S4`
