# 1단계-1 책 규칙 설계 (DB · RPC · 도메인 함수)

- 날짜: 2026-12-17
- 상태: 초안 (Lois 승인 대기)
- 관련: `CLAUDE.md`, `docs/db-schema.md` (3~8장), `교환독서앱_기획안.md` 5장·8장
- 브랜치: `feat/phase1-book-rules`

## 1. 왜 만드나
1단계 MVP를 다섯 덩어리로 나눠 차례로 만든다 (Lois 결정, 2026-12-17: 완성 후 친구들에게 공개, 순서대로 개발).
1. **책 규칙 (이 문서)** 2. 로그인 승인·온보딩 3. 홈·책장·상세·등록·Realtime·알림 4. 현황 대시보드 5. 장르·키워드 수집

책이 누구에게서 누구에게 가는지에 대한 규칙이 나머지 전부의 바닥이다. 화면 없이 **규칙만** 먼저 만들고, 앱(TypeScript)과 DB(Postgres)가 **같은 시나리오 표**로 검사받게 해서 두 쪽 규칙이 어긋나지 않게 한다.

## 2. 목표 / 비목표 / 실패 조건
**목표**
- `docs/db-schema.md` 4장 전이표 T1~T19 (2단계 전용 T11·T20·T21 제외)가 DB RPC와 TS 순수 함수 양쪽에서 똑같이 동작한다.
- 시나리오 표 한 파일을 고치면 양쪽 테스트가 함께 바뀐다.
- 승인된 멤버만 책 데이터를 보고, 누구도 테이블을 직접 바꾸지 못한다 (RPC로만).
- 5단원 버튼 매트릭스를 `availableActions(book, me)`가 그대로 낸다.

**비목표 (뒤 덩어리로)**
- 화면 전부, 관리자 승인 RPC `approve_member` (2번), 알림 발송·이벤트→푸시 연결 (3번), Realtime (3번), 결산 뷰 (`monthly_reads` 등, 4번 이후), `enrich-book`·정보나루 연동 (5번), 2단계 RPC (`mark_sent`, `force_transfer`, `reorder_queue`, `undo_event`).
- 단, `IN_TRANSIT` 상태 값과 `SEND` 이벤트 타입은 스키마에 둔다 (2단계에서 마이그레이션 없이 쓰게). 1단계 RPC는 IN_TRANSIT를 받는 쪽(T12~T16의 "IN_TRANSIT" 칸)도 지원한다.

**실패 조건**
- 같은 시나리오에서 TS와 DB 결과가 다르다.
- 클라이언트가 `books/requests/reads/events`를 직접 INSERT/UPDATE/DELETE 할 수 있다.
- pending 멤버가 책을 한 권이라도 본다.
- 두 사람이 동시에 같은 책 버튼을 눌러 상태가 깨진다 (행 잠금 없음).
- 에러 메시지에 코드·개발 용어가 그대로 화면에 나갈 수 있다.

## 3. 접근 방식
| 안 | 내용 | 장단점 |
|---|---|---|
| **1. 시나리오 표 하나 + 양쪽 테스트 (선택)** | 시나리오를 JSON 파일 하나에 적는다. vitest는 그대로 읽고, pgTAP 테스트 SQL은 스크립트가 생성한다. CI가 생성 결과가 최신인지 확인 | 처음에 생성 스크립트를 만들어야 함. 대신 규칙이 한 곳에 있고 어긋나면 CI가 잡음 |
| 2. 양쪽에 테스트를 따로 손으로 쓰기 | vitest와 pgTAP에 각각 같은 케이스를 적음 | 빠르지만 시간이 지나면 한쪽만 고쳐져 규칙이 어긋남. CLAUDE.md "같은 시나리오 표로 양쪽을 테스트"에 어긋남 |
| 3. 규칙을 DB에만 두고 앱은 DB에 물어보기 | 버튼 노출도 RPC로 조회 | 버튼마다 왕복, 오프라인일 때 판단 불가. CLAUDE.md "domain에 순수 함수"에 어긋남 |

**Lois가 1번을 승인함 (2026-12-17).**

## 4. Lois가 정한 것 (2026-12-17, `docs/db-schema.md`의 [제안] 해소)
1. **주인도 자기 책 대기열에 들어갈 수 있다. 단 아직 안 읽은 경우만.** (기획안 12장 기본값과 같음)
2. **읽기 시작일은 저장하지 않고 이벤트에서 계산한다.** `reads.started_at` 컬럼은 만들지 않는다.
3. **같은 ISBN 책이 여러 권일 때 한 사람이 둘 다 신청하지 못하게 막는다.**
4. **분실·탈퇴 규칙은 2단계로 미룬다.**
5. **등록 선택지는 세 가지.** ① 내가 지금 읽을래요 ② 이미 읽었어요 ③ 안 읽었지만 먼저 빌려줄래요 (빌더 점검 뒤 Lois 결정). 결정 1이 실제로 쓰이는 길이 ③이다.

## 5. 위 결정 때문에 바뀌는 규칙 (전이표 보정)
결정 1로 "주인이 아직 안 읽은 채로 책이 주인에게 돌아오는" 경우가 생긴다. 전이표를 이렇게 고친다. (`docs/db-schema.md` 4장도 같이 고친다)

- **신청 가능 조건** (`request_book`): active 멤버이고, 다음이 모두 아닐 때.
  - 이 책을 이미 읽음 (`reads`에 있음)
  - 지금 보유자
  - 이미 대기열에 있음, 또는 이미 이 책의 `pass_to`
  - 책이 ARCHIVED
  - **같은 ISBN의 다른 책(ARCHIVED 아님)을** 이미 읽었거나, 보유 중이거나, 대기열·`pass_to`에 있음 (결정 3. ISBN이 null이면 검사 안 함)
  - 주인이라고 막지 않는다 (결정 1). 주인이 이미 읽었으면 첫 조건에서 막힌다.
- **T12 보정 (받는 사람이 주인, Lois 결정 2026-12-18):** 주인이 이 책을 직접 신청해 받는 경우(주인의 `requests` 행이 있음, LEND_FIRST 경로)는 T13처럼 **READING** (holder=주인, requests 행 제거). 그렇지 않고 남은 대기열이 없으면 주인이 읽었든 안 읽었든 **AT_HOME** (holder=주인, pass_to=null, reads에 추가하지 않음). 안 읽은 주인은 나중에 AT_HOME에서 [읽고 싶어요](T8b)로 읽기 시작한다. 그 외(주인이 신청 안 했는데 다른 대기자가 있음 — 1단계에선 생기지 않음)는 READING.
- **등록 (T1/T2/T2b):** `register_book`은 불리언 `already_read` 대신 세 값 중 하나를 받는다 (`READ_NOW` / `ALREADY_READ` / `LEND_FIRST`).
  - `READ_NOW` → T1 READING (holder=주인)
  - `ALREADY_READ` → T2 AT_HOME, `reads(주인)` 추가
  - `LEND_FIRST` → **T2b AT_HOME, `reads` 추가 없음.** 주인은 아직 안 읽은 멤버로 취급된다.
- **T8b (주인이 안 읽은 채 집에 있는 책을 직접 읽기 시작):** AT_HOME이고 보유자=주인이고 주인이 안 읽었을 때, 주인의 [읽고 싶어요]는 대기열·전달 없이 바로 **READING** (holder 그대로, 이벤트 REQUEST). 대기자가 있으면 주인은 일반 신청처럼 대기열 뒤에 선다 (AT_HOME에는 대기자가 없으므로 실제로는 항상 바로 READING). `read_started_at`은 이 이벤트도 시작으로 본다.
- **T4 그대로:** 보유자=주인이 다 읽었고 대기열 없음 → AT_HOME.
- **T6 `reclaim_book`:** 주인이 아직 안 읽었어도 허용. 돌아오면 위 T12 보정에 따라 AT_HOME (읽으려면 T8b).
- **T15/T16 보정:** "holder=owner"일 때 AT_HOME으로 가는 것은 보유자가 이미 읽은 상태(READY_TO_PASS는 다 읽은 뒤에만 생김)라 그대로 둔다.

### 5.1 빌더 점검 뒤 정한 것 (Claude 판단, Lois 확인 대상)
- **pass_to와 대기열:** 받을 사람으로 정해진 사람도 `requests` 행은 **받을 때(T13)까지 남긴다.** 대기 순번과 `nextReceiver`는 pass_to를 빼고 센다. pass_to가 취소하면(T14~16) 그 행을 지우고 재계산.
- **따로 읽었어요(T18):** 보유자는 못 누른다(`error.isHolder`, 보유자는 [다 읽었어요]를 쓴다). pass_to가 누르면 "취소 + 완독"으로 처리해 T14~16처럼 재계산.
- **완독일:** 오늘이면 `now()`, 지난 날짜면 그날 12:00(Asia/Seoul). 미래만 거부, 시작일보다 이른 날짜는 막지 않음(따로 읽은 경우가 있어서). `update_finished_at`은 본인 `reads` 행만, `finished_at_edited = true`.
- **같은 ISBN 검사는 `request_book`에서만.** 등록은 막지 않는다(기획안 6.5: 같은 책을 두 명이 각자 살 수 있음, 화면 경고는 3번 덩어리).
- **모임에서 빼기(T19):** 주인이 책을 갖고 있을 때만(AT_HOME, 또는 주인이 보유한 READING). 빼면 그 책의 `requests`를 지운다.
- **이벤트 payload:** 1단계부터 채운다. 바뀌기 전 `books` 행과 지운 `requests` 행. 2단계 되돌리기가 마이그레이션 없이 쓰게.

## 6. 만들 것
### 6.1 DB (마이그레이션, 기존 0001~0004 뒤에 이어서)
CLAUDE.md 순서: 타입·테이블 → 인덱스 → RLS → RPC → 뷰. 파일은 기능별로 나눠도 되지만 이 순서를 지킨다.
- 타입: `book_status`, `read_via` (`docs/db-schema.md` 3장 그대로)
- 테이블: `books`, `requests`, `reads`(**`started_at` 없음**), `events`, `book_genres`, `book_keywords`, `kdc_classes` — 3장 그대로, 제약조건 포함
- `kdc_classes` 시드: KDC 류(10개)와 강(100개)의 `code, name_ko, name_en`. 마이그레이션에 넣는다 (seed.sql이 아니라. 운영 DB에도 필요하므로)
- 인덱스: 3장 + `requests (book_id, priority, requested_at)`
- RLS·권한: 7장 그대로. 0004처럼 `service_role`에 필요한 권한을 명시적으로 준다 (원격은 자동 권한 부여가 꺼져 있음). `anon`에는 아무것도 주지 않는다.
- 뷰 `member_book_status`: 기획안 8장 정의 + `HOLDING` 상태 보유자 relation = `HOLDING`, `security_invoker = true`. `is_read` 플래그를 따로 낸다.
- 함수 `read_started_at(book_id, member_id)` (또는 뷰): 결정 2. 그 사람이 마지막으로 책을 **받은(RECEIVE, to_id=본인)** 시각, 또는 T8b로 직접 읽기 시작한 REQUEST 시각, 없으면 **등록(REGISTER, `READ_NOW`)** 시각. 따로 읽음(SEPARATE)은 null.

### 6.2 RPC (1단계분 9개)
`register_book`, `request_book`, `cancel_request`, `finish_reading`, `reclaim_book`, `mark_received(book_ids bigint[])`, `mark_read_separately`, `update_finished_at`, `archive_book`.
- 공통 규칙 (`docs/db-schema.md` 6장): `security definer`, `set search_path = ''`(0단계 함수와 같게 스키마를 다 적음), 시작에 책 행 `for update` 잠금 → 권한 → 상태 검증 → 변경 → `events` 기록, 한 트랜잭션.
- `mark_received`는 여러 권을 받는다. **id 순서로 잠가서** 교착을 피하고, 한 권이라도 실패하면 전부 취소.
- 실패는 `raise exception using errcode = 'P0001', message = '<i18n 키>'`. 키 목록은 6.4.
- 모든 RPC는 `authenticated`에만 실행 권한. pending·removed 멤버는 거부.
- `register_book`의 `owner_id`: 다른 active 멤버를 주인으로 지정할 수 있다 (기획안 6.5). 등록자는 `created_by`.
- 완독일 입력(`finish_reading`, `mark_read_separately`, `update_finished_at`): 날짜 하나를 받는다 (Asia/Seoul 기준 날짜, 기본 오늘). 미래 날짜는 거부.

### 6.3 TypeScript 도메인 (`apps/web/src/domain/`)
- `nextState(book, actor, action)` → 다음 책 상태 또는 실패 키. DB RPC와 같은 규칙.
- `availableActions(book, me)` → 5장 버튼 매트릭스.
- `nextReceiver(book)` → 대기열 1번 (priority → requested_at).
- 입력 타입은 `supabase gen types`로 만든 DB 타입에서 가져온다. `any` 금지.
- 순수 함수만. 네트워크·시간 호출 없음 (시각은 인자로).

### 6.4 실패 키 (i18n)
RPC와 TS가 같은 키를 쓴다. 화면 문구(ko/en)는 3번 덩어리에서 붙이지만, 키는 지금 `i18n/{ko,en}.ts`에 넣어 둔다 (CLAUDE.md: 키 추가 시 ko/en 둘 다).
예: `error.notActiveMember`, `error.notHolder`, `error.notReceiver`, `error.notOwner`, `error.alreadyRead`, `error.alreadyQueued`, `error.sameIsbnBusy`, `error.isHolder`, `error.archived`, `error.badState`, `error.futureDate`. 최종 목록은 빌더가 시나리오를 쓰면서 확정.

### 6.5 시나리오 표와 테스트
- 시나리오 파일 하나 (JSON). 한 줄 = 시작 상태(책 상태·주인·보유자·pass_to·대기열·완독자, 같은 ISBN 다른 책이 있으면 그것도) + 누가 + 어떤 행동 → 기대 결과(상태·보유자·pass_to·대기열·완독자·이벤트 타입) 또는 실패 키.
- 사람은 가상 닉네임(보리·모모·두부·콩이·밤톨)으로 쓰고, 테스트가 고정 uuid로 바꾼다.
- **모든 전이 행(T1~T19, T2b·T8b, 5장 보정 포함)과 신청 불가 조건 하나하나**에 시나리오가 최소 1개.
- vitest: 시나리오를 읽어 `nextState`를 검사. 버튼 매트릭스는 따로 표 테스트.
- pgTAP: 생성 스크립트가 시나리오 → `supabase/tests/` 아래 SQL 파일을 만든다. 생성 파일도 커밋하고, CI에서 다시 생성해 차이가 있으면 실패.
- 추가 pgTAP (시나리오 밖): `docs/db-schema.md` 7장 필수 케이스 (pending은 books 0행, 클라이언트 `update books` 거부 등), `mark_received` 여러 권 중 하나 실패 시 전부 취소.

## 7. 빌더에게 맡기는 것
- 마이그레이션 파일을 몇 개로 나눌지, 파일 이름 (기존 `2026121600000N_000N_*.sql` 형식 유지)
- 시나리오 JSON 위치와 필드 이름, 생성 스크립트 언어 (Node 권장, 이미 저장소에 있음)
- `read_started_at`을 함수로 할지 뷰로 할지
- `kdc_classes` 영문 이름 번역
- 실패 키의 최종 목록

## 8. 끝났다고 말하는 기준
- `npm test`, `typecheck`, `lint` 통과, `supabase db reset` + `supabase test db` 통과, 생성 파일 최신.
- 시나리오 수 ≥ 전이 행 수 + 신청 불가 조건 수.
- `docs/db-schema.md`가 4~5장 결정을 반영 (`[제안]` 표시 정리, `reads.started_at` 제거, T12 보정).
- 원격 DB 반영(`db push --remote`)은 PR merge 뒤 Lois 확인을 받고 한다.
