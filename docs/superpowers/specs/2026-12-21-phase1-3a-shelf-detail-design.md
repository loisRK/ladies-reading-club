# 1단계-3a 책장·책 상세·버튼·실시간 — 설계

- 날짜: 2026-12-21
- 브랜치: `feat/phase1-home`
- 상위 순서: 1단계 3번 덩어리를 셋으로 나눔 → **3a 책장·상세·버튼·Realtime** / 3b 책 등록(정보나루 검색 + 직접 입력) / 3c 홈(할 일)·책 알림·배지·배송 정보 표시. PR도 각각.

## 1. 왜 / 무엇
친구들이 **책을 둘러보고(책장), 한 권의 상태와 여정을 보고(상세), 자기가 할 수 있는 행동을 누르는(버튼)** 화면. 1번 덩어리에서 만든 책 규칙(RPC 9개, `availableActions`, 시나리오 표)을 처음으로 화면에 연결한다. 친구가 누르면 내 화면도 바로 바뀐다(원칙 5).

## 2. 목표 / 비목표 / 안티목표
**목표**
- 하단 탭(홈·책장·나)과 책장 화면, 책 상세 화면.
- 상세의 버튼으로 1단계 RPC 전부 호출: 읽고 싶어요, 신청 취소, 다 읽었어요, 받았어요, 돌려받기, 따로 읽었어요, 모임에서 빼기, 책 정보 수정.
- books·requests·reads·events 변경이 열린 화면에 바로 반영.
- 새 RPC `update_book_info` (주인이 제목·저자·출판사·표지 주소 수정).

**비목표 (다른 묶음)**
- 홈의 할 일 목록, 책 알림, 앱 배지, 배송 정보 표시 → 3c. (이번 묶음의 RPC 호출은 알림을 보내지 않는다. 알림 종류 추가는 3c.)
- 책 등록 화면 → 3b. 로컬 확인용 책은 이번에 `seed.sql`에 **새로 넣는다** (지금 seed엔 멤버만 있음, 5.9).
- 현황 탭 → 4번. 탭 바에는 아직 넣지 않는다.
- 2단계: [보냈어요]/IN_TRANSIT 만들기, 강제 전달, 대기 순서 변경, 5초 되돌리기, 완독일 고치기 화면(`update_finished_at`).

**안티목표 (기능은 돌아가도 실패로 보는 것)**
- 화면에 개발 용어("에러 코드", "서버" 등)나 RPC 오류 원문이 보인다.
- 클라이언트가 `books/requests/reads/events`를 직접 쓴다.
- 할 수 없는 버튼이 보이고 눌렀더니 실패한다. (버튼은 `availableActions` 결과만)
- 화면 규칙이 DB 규칙과 어긋난다 (같은 상태에서 화면은 버튼을 주는데 RPC는 거부).

## 3. 제약
- CLAUDE.md 코딩 규칙 전부: RPC로만 상태 변경, 문자열은 i18n(ko/en), `tokens.css` 변수만, 375px·터치 44px, `any` 금지, 생성 타입 사용.
- 시각은 Asia/Seoul로 표시. 날짜 입력은 `YYYY-MM-DD` 보장(1단계-1 Note).
- 운영 DB 변경(마이그레이션)은 merge 전 Lois 확인 후 `db push`.

## 4. 접근 (Lois 결정)
| 안 | 내용 | 판단 |
|---|---|---|
| **A. 전체를 한 번에 받아 앱에서 계산** | 앱이 책·신청·완독·멤버를 통째로 한 쿼리로 받고, 필터·버튼·상태 문구는 도메인 함수로 계산. Realtime 변경 시 그 쿼리 하나만 무효화 | **선택** (Lois 2026-12-21, 추천안). 5명·책 수십 권 규모, DB와 TS가 같은 시나리오 표로 맞춰진 도메인 함수를 그대로 씀 |
| B. 화면마다 DB 뷰 | 화면별 쿼리·뷰, 버튼 판단도 뷰에서 | 탈락: 버튼 규칙을 두 군데서 맞춰야 하고 무효화 경로가 화면 수만큼 늘어남. 규모 이점은 이 모임에 해당 없음 |

**책장 카드 버튼 (Lois 결정 2026-12-21):** 카드는 **보기만**. 버튼은 책 상세에서만. (2열 카드가 빽빽해지고, 되돌리기 없는 1단계에서 오조작 위험)

## 5. 설계

### 5.1 데이터
- **`library` 쿼리** (`qk.library`): 한 번에 받는다.
  - `books` (ARCHIVED 제외), `requests` (전부, `priority, requested_at` 순), `reads` (전부), `members` (active, id·display_name).
  - 순수 함수 `buildLibrary(rows) → { books: LibraryBook[], members }`. `LibraryBook` = 화면용 책 정보(id, title, author, publisher, coverUrl, status, owner, holder, passTo, isbn) + 도메인 `BookState`(queue, readers, otherBooks). 같은 ISBN 검사용 `otherBooks`도 여기서 채운다.
- **`bookEvents(bookId)` 쿼리**: 상세를 열 때만. 그 책의 `events` (시간순). events는 계속 늘어서 `library`에 넣지 않는다.
- **Realtime**: 마이그레이션으로 `books, requests, reads, events`를 `supabase_realtime` 발행에 추가. 앱 셸에서 한 채널로 네 표를 구독 → `library` 무효화, events 변경이면 해당 `bookEvents`도 무효화. 채널 이름은 기존 규칙대로 고유(`crypto.randomUUID()`). RLS가 Realtime에도 적용되므로 active 멤버만 받는다.

### 5.2 탭 바
- 하단 고정: **홈 · 책장 · 나** (현황은 4번에서 추가). 아이콘 + 글자, 지금 탭 강조. 홈은 이번엔 기존 자리표시 그대로.
- 라우트: `/` 홈, `/shelf` 책장, `/books/:id` 상세, `/me` 나. 상세는 탭 바 위에 [뒤로].

### 5.3 책장 (`/shelf`)
- **필터 칩** (하나만 선택, 기본 `전체`):
  - `전체`
  - `신청 가능`: 나에게 `availableActions(...).primary`에 `request`가 있는 책. (HOLDING·AT_HOME·RETURNING 등 상태와 관계없이 "내가 지금 신청할 수 있는가"로 정의 — 제 판단, 상태 기준으로 하면 이미 읽은 책·내가 대기 중인 책이 섞임)
  - `읽는 중`: status = READING
  - `내가 읽은 책`: readers에 나 있음
  - `내 책`: owner = 나
- **검색창**: 제목·저자 부분 일치, 대소문자·앞뒤 공백 무시, 앱 안에서 거름. (타이핑은 책 검색 때만 — 원칙 4에 해당)
- **카드 2열**: 표지(없으면 토큰 색 바탕에 제목 글자 — 제 판단), 제목(2줄 말줄임), 상태 뱃지(짧은 문구), 버튼 없음. 탭 → 상세.
- 정렬: 최근 등록순 (제 판단).
- 빈 상태: 필터 결과가 없으면 "조건에 맞는 책이 없어요"; 책이 하나도 없으면 "아직 등록된 책이 없어요" (등록 버튼은 3b에서 붙임).

### 5.4 상태 문구 (기획안 5.2 + HOLDING)
| 상태 | 상세의 한 줄 | 카드 뱃지 |
|---|---|---|
| READING | 📖 {보유자} 읽는 중 | 읽는 중 |
| READY_TO_PASS | 📦 {보유자} → {받을 사람} | 전달 예정 |
| IN_TRANSIT | 🚚 {보유자} → {받을 사람} 전달 중 | 전달 중 |
| RETURNING | 🏠 {보유자} → {주인} 반납 | 반납 중 |
| HOLDING | 📚 {보유자}가 보관 중 | 보관 중 |
| AT_HOME | 🗄️ {주인} 책장에 있음 | 주인 책장 |

HOLDING 문구는 기획안 이후에 생긴 상태라 제 판단으로 정함 (Lois 이의 없음, 2026-12-21).

### 5.5 책 상세 (`/books/:id`)
위에서부터:
1. 표지(크게), 제목, 저자·출판사, **주인 줄을 따로 크게: "🏠 보리의 책"** (내 책이면 "🏠 내 책"). 누구 책인지 한눈에 (Lois 2026-12-21).
2. 상태 한 줄 (5.4). 내 관련 안내(`availableActions.note`: 읽은 책이에요 ✓ / 보내 주세요 / 보관 중 / 돌려주세요).
3. **버튼 영역**: `primary`는 큰 버튼, `more`는 [더보기] 안. 순서는 `availableActions`가 준 순서.
4. **여정 = 읽은 사람 순서** (Lois 결정 2026-12-21, ①안): `🏠 보리(주인) → 모모 → 두부 → (지금) 콩이 → 대기: 밤톨`
   - 맨 앞은 항상 주인, "주인" 표시를 붙여 구분. 주인에게 반납됐다 다시 나간 구간은 여정에 넣지 않는다(기록에서만 보임).
   - 가운데는 **돌려 읽기로 다 읽은 사람**(reads.via=CIRCULATION, 주인 제외)을 완독 시각순. 따로 읽은 사람은 여정에 넣지 않고 완독자 목록에만.
   - 주인이 안 읽고 먼저 빌려준 책(LEND_FIRST)을 나중에 읽으면, 맨 앞 주인과 별개로 읽은 자리에 "보리(주인)"를 한 번 더 넣는다.
   - "(지금)" = 현재 보유자가 아직 안 읽었고 READING일 때만. READY_TO_PASS·RETURNING이면 "(지금) 보유자 → 받을 사람" 화살표 문구, HOLDING은 "(보관 중) 보유자".
   - "대기" = queue 순서 그대로(pass_to는 위 화살표로 이미 나오므로 제외).
   - 순수 함수 `journey(book, reads)` — events가 필요 없어 `library`만으로 계산.
5. **완독자**: 이름 목록, 따로 읽은 사람은 작은 "따로 읽음" 표시.
6. **기록** (기본 접힘): events를 "12/3 모모 → 두부 받음" 같은 문장으로. 이벤트 종류별 문구는 i18n. 날짜는 Asia/Seoul `M/D`.

ARCHIVED 책이거나 없는 id → "책을 찾을 수 없어요" + [책장으로].

### 5.6 버튼 동작
| UiAction | 문구 | RPC | 확인 단계 |
|---|---|---|---|
| request | 읽고 싶어요 (단, **주인·AT_HOME·안 읽음**이면 "지금 읽을래요" — T8b는 바로 읽기 시작) | `request_book` | 없음 |
| cancel | 신청 취소 | `cancel_request` | 화면 안 2단계 확인 (받을 차례인 사람이 취소하면 다음 사람으로 넘어가므로) |
| finish | 다 읽었어요 | `finish_reading(p_finished_on)` | 날짜 칸(기본 오늘, 오늘 이후 선택 불가) + [확인] |
| receive | 받았어요 | `mark_received([id])` | 없음 |
| reclaim | 돌려받기 | `reclaim_book` | 없음 |
| separate | 따로 읽었어요 (더보기) | `mark_read_separately(p_finished_on)` | 날짜 칸 + [확인] |
| archive | 모임에서 빼기 (더보기) | `archive_book` | 화면 안 2단계 확인 (되돌릴 수 없음) |
| edit | 책 정보 수정 (더보기) | `update_book_info` | 수정 폼 |

- 확인 단계는 1단계-2의 [지우기]처럼 **모달 없이 화면 안**에서.
- 누르는 동안 버튼 잠금(중복 호출 방지). 성공 → `library`(+`bookEvents`) 무효화, 짧은 완료 문구. 실패 → `RpcError.key`(FAIL_KEYS)를 i18n 문구로, 모르는 오류는 `error.unknown`.
- `archive` 성공 → 책장으로 이동.
- RPC 호출 래퍼는 `lib/books.ts` (기존 `members.ts`의 RPC·오류 매핑 패턴 재사용).

### 5.7 새 RPC `update_book_info`
- 시그니처: `update_book_info(p_book_id bigint, p_title text, p_author text, p_publisher text, p_cover_url text) → void`
- 순서(규칙대로): 책 `for update` 잠금 → actor active → 책 존재(`error.notFound`) → ARCHIVED면 `error.archived` → 주인 아니면 `error.notOwner` → 값 검증 → UPDATE → `events`에 `EDIT`.
- payload는 **기존 규약 유지** (제 판단): `_payload(바뀌기 전 행) || {"changes": {칸: {"before":…, "after":…}}}`. 2단계 되돌리기가 모든 이벤트를 같은 `book` 스냅샷으로 복원할 수 있게. 같은 `EDIT` 타입의 `update_finished_at`은 `read` 키를 쓰므로 기록 문장 함수는 `changes`/`read` 키로 구분한다. 아무 칸도 안 바뀌면 UPDATE·이벤트 없이 끝(멱등).
- 검증: 앞뒤 공백 제거, 제목 필수 1~200자, 저자·출판사 0~100자(빈칸은 null), 표지 주소는 null 또는 `https://`로 시작 ≤500자. 어긋나면 `error.badBookInfo` (새 키, ko "책 정보를 다시 확인해 주세요" / en "Please check the book details"). TS 쪽 같은 규칙 순수 함수 `validateBookInfo` + 공유 케이스 JSON(배송 정보처럼 TS 테스트와 pgTAP을 같은 JSON에서 생성).
- ISBN·KDC는 고치지 않는다 (메타데이터 수집 기준이라).

### 5.8 i18n
- 새 키: 탭 이름, 필터 칩, 상태 문구·뱃지(6종 × 2), 버튼 문구, 확인 문구, 빈 상태, 여정·완독자·기록 제목, 이벤트 종류별 기록 문장, `error.badBookInfo`.
- 금지어 검사 테스트(`i18n.test.ts`)가 새 키에도 적용됨.

### 5.9 시드 책 (제 판단)
- `seed.sql`에서 RPC를 그대로 불러 만든다 (`set local role authenticated` + `request.jwt.claims`로 멤버를 바꿔 가며). 테이블에 직접 넣지 않아 규칙과 어긋난 데이터가 생기지 않는다.
- **책은 모임에서 실제로 돌려 읽는 7권** (Lois 2026-12-21). 서지는 예스24 상세 페이지 기준 종이책 ISBN:

| # | 제목 | 저자 | 출판사 | ISBN13 | 시드 상태 (제 판단, 빌더가 주인·보유자 배분 조정 가능) |
|---|---|---|---|---|---|
| 1 | 궤도 | 서맨사 하비 (송예슬 옮김) | 서해문집 | 9791194413394 | READING, 대기열 2명 |
| 2 | 고래 | 천명관 | 문학동네 | 9788982819278 | READY_TO_PASS |
| 3 | 지상에서 우리는 잠시 매혹적이다 | 오션 브엉 (김목인 옮김) | 인플루엔셜 | 9791168343467 | RETURNING |
| 4 | 주와 연 | 청예 | 래빗홀 | 9791168343887 | HOLDING |
| 5 | 괴물, 용혜 | 김진영 | 안전가옥 | 9791193024959 | AT_HOME (ALREADY_READ) |
| 6 | 한국이 싫어서 | 장강명 | 민음사 | 9788937473074 | AT_HOME (LEND_FIRST) + 따로 읽은 사람 1명. **같은 ISBN 두 번째 권**을 다른 주인으로 하나 더 (READING) |
| 7 | 0 영 ZERO 零 | 김사과 | 작가정신 | 9791160262926 | READING (주인이 읽는 중, READ_NOW) |

- 7번 제목 끝 글자는 한자 `零`. IN_TRANSIT는 1단계 RPC로 못 만들므로 없음(2단계).
- 표지 주소는 전부 null (대체 표지 확인용). 주인·보유자·대기자는 가상 닉네임만 (보리, 모모, 두부, 콩이, 밤톨).
- 운영 DB: 같은 7권을 Lois가 시험 삼아 등록할 수 있다. **친구 초대 전에 운영의 시험용 책 데이터는 전부 지워 초기화**한다 (Lois 2026-12-21, 출시 체크리스트 항목 — 이번 묶음 범위 밖).

## 6. 테스트
- **도메인(vitest)**: `buildLibrary`(행 → BookState, 대기열 순서, otherBooks), 필터 5종, 검색, `journey`, 이벤트 문장, `validateBookInfo` 케이스 JSON, 상태 문구 매핑. `actions.test.ts`의 시나리오 일치 검사는 그대로.
- **화면(Testing Library)**: 책장 필터·검색·빈 상태·카드에 버튼 없음 / 상세 버튼이 `availableActions`대로, 확인 단계, 실패 문구, 주인 T8b 문구 / ARCHIVED·없는 책 / 탭 바 강조.
- **DB(pgTAP)**: `update_book_info` — 주인 성공·EDIT 이벤트 payload, 비주인 `error.notOwner`, ARCHIVED `error.archived`, pending 거부, 검증 케이스(JSON 생성) / 발행에 네 표가 들어갔는지.
- **실기기 (`phase0-checklist.md` H 표 새로)**: 두 폰에서 한쪽이 [읽고 싶어요] → 다른 폰 상세·책장이 새로고침 없이 바뀜 / 375px에서 카드·버튼 겹침 없음.

## 7. 빌더에게 맡기는 것
- 컴포넌트 분리, 파일 이름(폴더 구조는 CLAUDE.md대로).
- 탭 바 아이콘 모양(인라인 SVG, 토큰 색).
- 완료 문구를 보여 주는 방식(짧은 안내 한 줄, 모달·토스트 라이브러리 추가 없이).
- 이벤트 문장의 세부 표현(ko/en 자연스럽게).
