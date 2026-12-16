# DB 스키마 · RLS · 책 상태 전이표

> 기준: 기획안 v2 5장·8장 + 2026-12-16 확정 결정. **[제안]** 표시는 Lois 미승인 항목.
> Supabase Postgres. 마이그레이션 순서: ① 타입·테이블 → ② 인덱스 → ③ RLS → ④ RPC → ⑤ 뷰.

---

## 1. 용어
| 용어 | 뜻 |
|---|---|
| 주인 owner | 책을 산 사람. 다 돌면 돌아갈 곳 |
| 보유자 holder | 지금 실물 책을 가진 사람 |
| 받을 사람 pass_to | 보내야 할 상대. 전달 상태에서만 값이 있음 |
| 대기열 queue | 신청한 사람들. `priority` → `requested_at` 순 |
| 완독자 readers | 읽은 사람 (돌려 읽기 `CIRCULATION` / 따로 읽음 `SEPARATE`) |

## 2. 책 상태

| 상태 | 뜻 | pass_to | 화면 (ko) |
|---|---|---|---|
| `READING` | 보유자가 읽는 중 | null | 📖 {보유자} 읽는 중 |
| `READY_TO_PASS` | 다 읽음, 다음 사람에게 보낼 차례 | 대기열 1번 (고정) | 📦 {보유자} → {받을 사람} |
| `IN_TRANSIT` | 보냈음, 받는 사람 확인 대기 (2단계) | 유지 | 🚚 {보유자} → {받을 사람} 전달 중 |
| `HOLDING` | 다 읽었고 대기자 없음, 마지막 사람이 보관 (**확정**) | null | ☕ {보유자}가 보관 중 (신청 가능) |
| `RETURNING` | 주인에게 돌려줄 차례 | 주인 | 🏠 {보유자} → {주인} 반납 |
| `AT_HOME` | 주인이 갖고 있고 대기자 없음 | null | 🗄️ {주인} 책장에 있음 (신청 가능) |
| `ARCHIVED` | 모임에서 뺀 책 | null | 숨김 |

> "쉬는 책 ☕" 명칭은 시안의 추측. 최종 문구는 문구 사전에서 확정.

## 3. 테이블

```sql
create type member_role   as enum ('member','admin');
create type member_status as enum ('pending','active','removed');
create type book_status   as enum ('READING','READY_TO_PASS','IN_TRANSIT','HOLDING','RETURNING','AT_HOME','ARCHIVED');
create type read_via      as enum ('CIRCULATION','SEPARATE');

create table members (
  id             uuid primary key references auth.users(id) on delete cascade,
  display_name   text not null check (char_length(display_name) between 1 and 20),
  role           member_role   not null default 'member',
  status         member_status not null default 'pending',
  locale         text not null default 'ko' check (locale in ('ko','en')), -- 푸시 문구 언어. 앱이 폰 언어로 갱신
  installed_at   timestamptz,   -- 홈 화면 앱으로 처음 접속
  push_tested_at timestamptz,   -- 테스트 알림 수신 확인
  created_at     timestamptz not null default now()
);

create table books (
  id              bigint generated always as identity primary key,
  isbn            text,                    -- ISBN13
  title           text not null,
  author          text,
  publisher       text,
  cover_url       text,                    -- 정보나루 bookImageURL
  pub_date        date,
  page_count      int,
  description     text,
  kdc_code        text,                    -- 예: 813.7 (정보나루 class_no 또는 국중도 KDC)
  metadata_source text,                    -- 'library' | 'nl' | 'manual'
  metadata_raw    jsonb,                   -- 외부 응답 원본 (정보나루, 국중도 키별로)
  enriched_at     timestamptz,             -- null이면 재시도 대상
  owner_id        uuid not null references members(id),
  holder_id       uuid not null references members(id),
  status          book_status not null,
  pass_to_id      uuid references members(id),
  created_by      uuid not null references members(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint pass_to_matches_status check (
    (status in ('READY_TO_PASS','IN_TRANSIT','RETURNING')) = (pass_to_id is not null)
  ),
  constraint returning_goes_to_owner check (status <> 'RETURNING' or pass_to_id = owner_id),
  constraint at_home_with_owner     check (status <> 'AT_HOME'   or holder_id  = owner_id)
);
create index books_isbn_idx on books (isbn);

create table requests (                    -- 대기열
  book_id      bigint not null references books(id) on delete cascade,
  member_id    uuid   not null references members(id),
  requested_at timestamptz not null default now(),
  priority     int not null default 0,     -- 관리자 순서 조정용 (작을수록 앞)
  primary key (book_id, member_id)
);

create table reads (                       -- 완독 기록 (결산 원천)
  book_id            bigint not null references books(id) on delete cascade,
  member_id          uuid   not null references members(id),
  via                read_via not null,
  started_at         timestamptz,          -- [제안] 저장 대신 events에서 계산할 수도 있음
  finished_at        timestamptz not null default now(),
  finished_at_edited boolean not null default false,
  primary key (book_id, member_id)
);
create index reads_finished_at_idx on reads (finished_at);

create table events (                      -- append only. 타임라인·되돌리기·푸시 트리거
  id         bigint generated always as identity primary key,
  book_id    bigint references books(id) on delete cascade,
  actor_id   uuid not null references members(id),
  type       text not null check (type in (
               'REGISTER','REQUEST','CANCEL','FINISH','HOLD','RECLAIM','SEND','RECEIVE',
               'SEPARATE_READ','FORCE_TRANSFER','REORDER','EDIT','ARCHIVE','UNDO','MEMBER_APPROVED')),
  from_id    uuid,
  to_id      uuid,
  payload    jsonb,                        -- 되돌리기용 이전 상태 스냅샷
  created_at timestamptz not null default now()
);
create index events_book_idx on events (book_id, created_at);

create table push_subscriptions (
  id         bigint generated always as identity primary key,
  member_id  uuid not null references members(id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz                   -- 410/404 응답이면 행 삭제
);

-- 장르: KDC 계층 (확정: KDC 기반)
create table book_genres (
  book_id bigint not null references books(id) on delete cascade,
  depth   int  not null check (depth between 1 and 3), -- 1=류(8 문학) 2=강(81 한국문학) 3=목(813 소설)
  code    text not null,
  name_ko text not null,
  name_en text not null,
  primary key (book_id, depth)
);

-- 키워드: 정보나루 + 멤버 태그 (확정)
create table book_keywords (
  book_id  bigint not null references books(id) on delete cascade,
  keyword  text not null,
  source   text not null check (source in ('library','member')),
  weight   real not null default 1,
  added_by uuid references members(id),    -- source='member'일 때
  primary key (book_id, keyword, source)
);
```

- KDC 코드 → 이름(ko/en) 매핑은 정적 테이블 `kdc_classes(code, name_ko, name_en)`로 시드. 장르 미상이면 "미분류 / Uncategorized".

## 4. 상태 전이표

`queue` = 대기열 (finish 시점에 보유자 본인은 제외). 모든 전이는 `events`에 한 줄 기록.

| # | 지금 상태 | 행동 (RPC) | 누가 | 조건 | 다음 상태 | 바뀌는 값 | 이벤트 |
|---|---|---|---|---|---|---|---|
| T1 | (없음) | `register_book` | active 멤버 | "이미 읽었어요" 꺼짐 | READING | holder=owner | REGISTER |
| T2 | (없음) | `register_book` | active 멤버 | "이미 읽었어요" 켜짐 | AT_HOME | holder=owner, reads(owner) 추가 | REGISTER |
| T3 | READING | `finish_reading` | 보유자 | queue 있음 | READY_TO_PASS | pass_to=queue[0], reads(holder) 추가 | FINISH |
| T4 | READING | `finish_reading` | 보유자 | queue 없음, holder=owner | AT_HOME | reads 추가 | FINISH |
| T5 | READING | `finish_reading` | 보유자 | queue 없음, holder≠owner | **HOLDING** | reads 추가 | FINISH, HOLD |
| T6 | HOLDING | `reclaim_book` [돌려받기] | **주인** | — | RETURNING | pass_to=owner | RECLAIM |
| T7 | HOLDING | `request_book` | 안 읽은 멤버 | — | READY_TO_PASS | pass_to=신청자, requests 추가 | REQUEST |
| T8 | AT_HOME | `request_book` | 안 읽은 멤버 | — | READY_TO_PASS | pass_to=신청자 (주인에게 "보내주세요" 푸시) | REQUEST |
| T9 | RETURNING | `request_book` | 안 읽은 멤버 | — | READY_TO_PASS | pass_to=신청자 (반납 대신 바로 다음 사람) | REQUEST |
| T10 | READING / READY_TO_PASS / IN_TRANSIT | `request_book` | 안 읽은 멤버 | — | (그대로) | requests 추가 | REQUEST |
| T11 | READY_TO_PASS / RETURNING | `mark_sent` (2단계) | 보유자 | — | IN_TRANSIT | pass_to 유지 | SEND |
| T12 | READY_TO_PASS / RETURNING / IN_TRANSIT | `mark_received` | pass_to 본인 | 받는 사람=owner, queue 없음 | AT_HOME | holder=owner, pass_to=null | RECEIVE |
| T13 | READY_TO_PASS / RETURNING / IN_TRANSIT | `mark_received` | pass_to 본인 | 그 외 | READING | holder=받는 사람, pass_to=null, requests에서 제거, reads.started_at 후보 | RECEIVE |
| T14 | READY_TO_PASS / IN_TRANSIT | `cancel_request` | pass_to 본인 | 남은 queue 있음 | READY_TO_PASS | pass_to=새 queue[0] (양쪽 푸시) | CANCEL |
| T15 | READY_TO_PASS / IN_TRANSIT | `cancel_request` | pass_to 본인 | queue 없음, holder≠owner | HOLDING | pass_to=null | CANCEL |
| T16 | READY_TO_PASS / IN_TRANSIT | `cancel_request` | pass_to 본인 | queue 없음, holder=owner | AT_HOME | pass_to=null | CANCEL |
| T17 | 아무 상태 | `cancel_request` | 대기열 본인 (pass_to 아님) | — | (그대로) | requests 제거 | CANCEL |
| T18 | ARCHIVED 외 | `mark_read_separately` | 안 읽은 멤버 | 날짜 필수 (기본 오늘) | (그대로, 단 본인이 pass_to면 T14~16처럼 재계산) | reads(SEPARATE) 추가, requests 제거 | SEPARATE_READ |
| T19 | ARCHIVED 외 | `archive_book` | 주인 | 전달 상태 아님 | ARCHIVED | — | ARCHIVE |
| T20 | 아무 상태 | `force_transfer` (2단계) | 관리자 | — | READING (holder=to) | 대기열 무시 | FORCE_TRANSFER |
| T21 | 아무 상태 | `undo_event` (2단계) | 이벤트 actor 5초 내 / 관리자 | 그 뒤 다른 이벤트 없음 | payload 스냅샷 | 복원 | UNDO |

> T15: 받을 사람이 취소했고 대기자가 없으면, 보유자가 이미 다 읽은 상태이므로 HOLDING으로 간다. (기획안 v2에는 없던 경우. HOLDING 확정에 따른 자연스러운 결과라 이렇게 정함.)

**신청 불가:** 이미 읽은 사람, 현재 보유자, 이미 대기열에 있는 사람, ARCHIVED 책.
**주인 신청:** 기본은 불가 (안 읽었으면 T1으로 시작). **[제안]** 주인이 먼저 빌려준 경우 대기열 허용.
**[제안]** 같은 ISBN 책이 여러 권이면 한 사람이 둘 다 신청 못 하게 차단.

### 상태 그림
```
            register(안 읽음)          register(읽음)
                 │                         │
                 ▼                         ▼
             READING ──finish──┬─ queue 있음 ─▶ READY_TO_PASS ──sent──▶ IN_TRANSIT
                ▲              ├─ 주인이 보유 ─▶ AT_HOME               │
                │              └─ 그 외 ──────▶ HOLDING                │
                │                               │  │                  │
                │                     request ◀─┘  └─ reclaim ─▶ RETURNING
                │                        │                          │
                └──────── received ◀─────┴──────────────────────────┘
                                  (받는 사람=주인 & queue 없음 → AT_HOME)
```

## 5. 버튼 매트릭스 (1단계 기준, 도메인 함수 `availableActions(book, me)`)

| 나 \ 상태 | READING | READY_TO_PASS | HOLDING | RETURNING | AT_HOME |
|---|---|---|---|---|---|
| 보유자 | [다 읽었어요] | (보낼 차례 표시) | (보관 중 표시) | (반납 차례 표시) | — |
| 받을 사람 | — | [받았어요] | — | [받았어요] (주인) | — |
| 주인 (보유자 아님) | — | — | **[돌려받기]** | — | — |
| 대기열에 있음 | [신청 취소] | [신청 취소] | — | — | — |
| 안 읽은 멤버 | [읽고 싶어요] | [읽고 싶어요] | [읽고 싶어요] | [읽고 싶어요] | [읽고 싶어요] |
| 안 읽은 멤버 (더보기) | [따로 읽었어요] | 〃 | 〃 | 〃 | 〃 |
| 이미 읽은 멤버 | "읽은 책이에요 ✓" | 〃 | 〃 | 〃 | 〃 |
| 주인 (더보기) | [책 정보 수정] [모임에서 빼기] | 〃 | 〃 | 〃 | 〃 |

## 6. RPC 목록

| RPC | 단계 | 호출 가능자 | 전이 |
|---|---|---|---|
| `register_book(isbn, title, author, publisher, cover_url, owner_id, already_read)` | 1 | active | T1, T2 |
| `request_book(book_id)` | 1 | 안 읽은 active | T7~T10 |
| `cancel_request(book_id)` | 1 | 본인 | T14~T17 |
| `finish_reading(book_id, finished_at)` | 1 | 보유자 | T3~T5 |
| `reclaim_book(book_id)` | 1 | 주인 | T6 |
| `mark_received(book_ids bigint[])` | 1 | pass_to 본인 | T12, T13 |
| `mark_read_separately(book_id, finished_at)` | 1 | 안 읽은 active | T18 |
| `update_finished_at(book_id, finished_at)` | 1 | 본인 | finished_at_edited=true |
| `archive_book(book_id)` | 1 | 주인 | T19 |
| `approve_member(member_id)` | 1 | 관리자 | MEMBER_APPROVED |
| `mark_sent(book_id)` | 2 | 보유자 | T11 |
| `force_transfer(book_id, to_id)` | 2 | 관리자 | T20 |
| `reorder_queue(book_id, member_ids uuid[])` | 2 | 관리자 | REORDER |
| `undo_event(event_id)` | 2 | actor(5초)/관리자 | T21 |

공통: `security definer`, `set search_path = public`, 시작에 `select ... from books where id = $1 for update`, 실패는 `raise exception using errcode = 'P0001', message = '<i18n 키>'` (화면에는 사전 문구로 번역, 코드 노출 금지).

## 7. RLS

| 테이블 | SELECT | INSERT/UPDATE/DELETE (클라이언트) |
|---|---|---|
| members | active 멤버는 전원 / pending은 자기 행만 | 본인 `display_name`, `locale`, `installed_at`, `push_tested_at`만 UPDATE (컬럼 권한 + 정책). role/status 변경 불가 |
| books, requests, reads, events | active 멤버만 | **전부 금지** → RPC로만 |
| book_genres, book_keywords | active 멤버만 | 금지 (enrich-book = service_role). 멤버 태그는 3단계 RPC |
| push_subscriptions | 본인 행 | 본인 행 INSERT/DELETE |
| kdc_classes | 로그인 사용자 | 금지 |

- 헬퍼: `is_active_member()`, `is_admin()` — `security definer`, `stable`.
- 뷰는 전부 `with (security_invoker = true)`.
- pgTAP 필수 케이스: pending은 books 0행 / 남의 push_subscriptions 안 보임 / 클라이언트 `update books` 거부 / 보유자 아닌 사람 `finish_reading` 거부 / 읽은 사람 `request_book` 거부 / 주인 아닌 사람 `reclaim_book` 거부.

## 8. 뷰
- `member_book_status`: 기획안 8장 그대로 + `HOLDING`이면 보유자 relation = `HOLDING`. 
- `monthly_reads`, `yearly_summary`, `book_yearly_stats`: 기획안 8장 그대로 (Asia/Seoul 기준).
- `monthly_genre_reads`: `book_genres.depth = 1`(KDC 류) 기준으로 변경.
- `member_keyword_reads`: 그대로.

## 9. 외부 데이터 흐름 (확정 API)
1. 등록 화면 검색 → Edge Function `book-search` → 정보나루 도서 검색 (키는 서버에만)
2. 사용자가 고르면 `register_book` (즉시 완료)
3. books INSERT → Database Webhook → `enrich-book`: 정보나루 상세(+키워드) → 부족하면 국중도 ISBN 서지로 보완 → `kdc_code`, `book_genres`, `book_keywords(library)`, `enriched_at`
4. 실패 시 `enriched_at` null 유지 → 하루 한 번 재시도
5. 검색 결과에 없으면 직접 입력 (제목·저자), 장르 "미분류", 주인이 KDC 류를 직접 고를 수 있음
- 정확한 응답 필드명은 0단계에서 실제 호출로 확인 후 이 절을 갱신.

**0단계 확인 메모 (2026-12-16, 키 발급 전 문서 확인)**
- 정보나루 검색 파라미터는 문서상 `keyword` (`title` 아님). `pageNo`, `pageSize` 사용. 엔드포인트는 문서 예시대로 `http://data4library.kr/api/...`, JSON은 `format=json`.
- `srchDtlList`, `keywordList` 경로·파라미터(`isbn13`, `loaninfoYN`, `additionalYN`)는 문서와 일치.
- 정보나루 응답 필드명은 공식 페이지에 없음 → `fixtures/`는 가정. 실제 응답으로 교체 필요 (E2~E7).
- 국중도 `https://www.nl.go.kr/seoji/SearchApi.do` 파라미터(`cert_key`, `result_style`, `page_no`, `page_size`, `isbn`)와 출력 필드명(TITLE, AUTHOR, EA_ISBN, KDC, PAGE, PUBLISH_PREDATE, TITLE_URL 등)은 공식 문서로 확인. 최상위 `docs[]` 배열 구조는 미확인.
- 키 없는 환경에서 `book-search`는 `500 server_misconfigured`.
