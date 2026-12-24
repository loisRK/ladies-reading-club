# DB 스키마 · RLS · 책 상태 전이표

> 기준: 기획안 v2 5장·8장 + 2026-12-16·17·18 확정 결정. **[제안]** 표시는 Lois 미승인 항목.
> 실제 구현: 마이그레이션 `20261218000001`~`05` (0005~0009), `20261220000001`~`03` (0010~0012, 1단계-2 온보딩·배송·발신함), `20261222000002` (0017, 보낼 사람의 배송 정보 열람), `20261222000004` (0019, 책 알림 트리거). 아래 3·4·6·7·8장은 구현과 일치.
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
| `IN_TRANSIT` | 보냈음, 받는 사람 확인 대기 ([보냈어요]는 선택 단계) | 유지 | 🚚 {보유자} → {받을 사람} 전달 중 |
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
create type register_mode as enum ('READ_NOW','ALREADY_READ','LEND_FIRST');  -- 책 등록 3가지 방식

create table members (
  id             uuid primary key references auth.users(id) on delete cascade,
  display_name   text not null check (char_length(display_name) between 1 and 20),
  role           member_role   not null default 'member',
  status         member_status not null default 'pending',
  locale         text not null default 'ko' check (locale in ('ko','en')), -- 푸시 문구 언어. 앱이 폰 언어로 갱신
  installed_at   timestamptz,   -- 홈 화면 앱으로 처음 접속
  onboarded_at   timestamptz,   -- 온보딩을 끝낸 시각 (0011). 클라이언트 UPDATE 불가, finish_onboarding RPC로만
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
  enriched_at     timestamptz,             -- null이면 재시도 대상 (KDC가 생겼을 때 채움)
  enrich_attempts smallint not null default 0, -- (0024) enrich-book 시도 횟수, 30회 상한
  enrich_tried_at timestamptz,             -- (0024) 마지막 시도
  enrich_last_error text,                  -- (0024) 마지막 실패 (상태 코드 정도, 개인정보 없음)
  owner_id        uuid not null references members(id),
  holder_id       uuid not null references members(id),
  status          book_status not null,
  pass_to_id      uuid references members(id),
  created_by      uuid not null references members(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  state_since     timestamptz not null default now(), -- (0026) 지금 상태가 시작된 시각. 리마인드 일수 기준.
                                           --   before update 트리거 books_state_since: status·holder_id·pass_to_id 중
                                           --   하나라도 바뀌면 now(). 기존 책은 마지막 events(EDIT·ARCHIVE 제외), 없으면 created_at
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
  finished_at        timestamptz not null default now(),
  finished_at_edited boolean not null default false,
  primary key (book_id, member_id)
);
create index reads_finished_at_idx on reads (finished_at);
-- 읽기 시작일은 저장하지 않는다 (확정). 8장의 read_started_at(book_id, member_id)가 events에서 계산:
--   마지막 RECEIVE(to=본인) / T8b REQUEST(주인이 직접 읽기 시작) / REGISTER(mode=READ_NOW, to=주인, 대신 등록해도 주인 기준) 중 가장 늦은 것.
--   따로 읽음(SEPARATE)이면 null.

create table events (                      -- append only. 타임라인·되돌리기·푸시 트리거
  id         bigint generated always as identity primary key,
  book_id    bigint references books(id) on delete cascade,
  actor_id   uuid not null references members(id),
  type       text not null check (type in (
               'REGISTER','REQUEST','CANCEL','FINISH','HOLD','RECLAIM','SEND','RECEIVE',
               'SEPARATE_READ','FORCE_TRANSFER','REORDER','EDIT','ARCHIVE','UNDO','MEMBER_APPROVED')),
  from_id    uuid,
  to_id      uuid,
  payload    jsonb,                        -- 되돌리기용 이전 상태 스냅샷 (아래 payload 형식)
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

-- 0010: 배송 정보. 본인만 읽음. 쓰기는 save_shipping / clear_shipping RPC로만.
-- (책 보유자가 읽는 길은 1단계-3에서 연다. events·푸시 params에는 배송 정보를 남기지 않는다.)
create table member_shipping (
  member_id      uuid primary key references members(id) on delete cascade,
  recipient_name text not null check (char_length(recipient_name) between 1 and 30), -- 받는 사람 이름 (표시 이름과 별도)
  phone          text not null check (phone ~ '^[0-9+()\- ]+$'
                                      and char_length(regexp_replace(phone, '[^0-9]', '', 'g')) between 7 and 15), -- 해외 번호 허용
  address        text not null check (char_length(address) between 1 and 200),
  address_detail text check (address_detail is null or char_length(address_detail) <= 100),
  updated_at     timestamptz not null default now()
);

-- 0011: 알림 발신함. 문구는 저장하지 않고 보낼 때 받는 사람 locale로 만든다.
create type push_kind     as enum ('member_waiting','member_approved');
-- 0018: 책 알림 7종 추가 (별도 마이그레이션 — add value는 같은 트랜잭션에서 못 씀)
--   alter type push_kind add value 'book_coming' | 'book_requested' | 'book_received' | 'book_receiver_changed'
--                                | 'book_request_canceled' | 'book_reclaim' | 'book_registered'
--                                | 'book_sent' | 'book_sent_many';   -- 0020
--                                | 'remind_send' | 'remind_return' | 'remind_reading' | 'remind_receive'; -- 0025
create type outbox_status as enum ('pending','sent','failed','skipped');

create table push_outbox (
  id           bigint generated always as identity primary key,
  recipient_id uuid not null references members(id) on delete cascade,
  kind         push_kind not null,
  params       jsonb not null default '{}',   -- 문구에 넣을 값만. 배송 정보 등 개인정보 금지
  send_after   timestamptz not null default now(),
  status       outbox_status not null default 'pending',
  attempts     int not null default 0,        -- 잡을 때마다 +1, 3회 상한
  last_error   text,                          -- 상태 코드 등만
  created_at   timestamptz not null default now(),
  sent_at      timestamptz,
  claimed_at   timestamptz                    -- 잡은 지 30초 안이면 다시 안 잡음
);
create index push_outbox_status_send_after_idx on push_outbox (status, send_after);

-- 0026: 보낸 리마인드 기록. state_since가 키에 있어 상태가 바뀌면 새로 센다. 같은 날 두 번 실행돼도 한 번만.
-- RLS 켜고 정책 없음. anon·authenticated 권한 회수, service_role 에는 select 만 grant (insert 는 security definer 인 send_reminders() 가 함).
create table book_reminders (
  book_id      bigint not null references books(id) on delete cascade,
  kind         push_kind not null,
  stage        smallint not null check (stage in (1, 2)),
  state_since  timestamptz not null,       -- 보낼 때의 books.state_since
  recipient_id uuid not null references members(id),
  sent_at      timestamptz not null default now(),  -- 그 실행의 시작 시각
  primary key (book_id, kind, stage, state_since)
);
```

- `events.payload` 형식 (1단계부터 채움, 2단계 되돌리기가 마이그레이션 없이 쓰게):
  `{ "book": <바뀌기 전 books 행>, "removed_requests": [<지운 requests 행>...] }`
  - REGISTER: `book`은 null, `mode`(register_mode) 추가.
  - EDIT(`update_finished_at`): `read`(바뀌기 전 reads 행) 추가.
  - 한 RPC가 이벤트 두 줄을 남기는 경우(FINISH+HOLD, CANCEL+SEPARATE_READ)는 **같은 payload를 공유**한다. 2단계 undo는 이 쌍을 한 덩어리로 되돌려야 함.
- KDC 코드 → 이름(ko/en) 매핑은 정적 테이블 `kdc_classes(code, name_ko, name_en)`로 시드. 장르 미상이면 "미분류 / Uncategorized".

## 4. 상태 전이표

`queue` = 대기열 (finish 시점에 보유자 본인은 제외). 모든 전이는 `events`에 한 줄 기록.

| # | 지금 상태 | 행동 (RPC) | 누가 | 조건 | 다음 상태 | 바뀌는 값 | 이벤트 |
|---|---|---|---|---|---|---|---|
| T1 | (없음) | `register_book` | active 멤버 | mode=`READ_NOW` | READING | holder=owner | REGISTER |
| T2 | (없음) | `register_book` | active 멤버 | mode=`ALREADY_READ` | AT_HOME | holder=owner, reads(owner, CIRCULATION) 추가 | REGISTER |
| T2b | (없음) | `register_book` | active 멤버 | mode=`LEND_FIRST` (안 읽었지만 먼저 빌려줌) | AT_HOME | holder=owner, **reads 추가 없음** (주인은 안 읽은 멤버) | REGISTER |
| T3 | READING | `finish_reading` | 보유자 | queue 있음 | READY_TO_PASS | pass_to=queue[0], reads(holder) 추가 | FINISH |
| T4 | READING | `finish_reading` | 보유자 | queue 없음, holder=owner | AT_HOME | reads 추가 | FINISH |
| T5 | READING | `finish_reading` | 보유자 | queue 없음, holder≠owner | **HOLDING** | reads 추가 | FINISH, HOLD |
| T6 | HOLDING | `reclaim_book` [돌려받기] | **주인** | — | RETURNING | pass_to=owner | RECLAIM |
| T7 | HOLDING | `request_book` | 안 읽은 멤버 | — | READY_TO_PASS | pass_to=신청자, requests 추가 | REQUEST |
| T8 | AT_HOME | `request_book` | 안 읽은 멤버 (주인 아님) | — | READY_TO_PASS | pass_to=신청자 (주인에게 "보내주세요" 푸시) | REQUEST |
| T8b | AT_HOME | `request_book` | **주인** (안 읽음, 보유자=주인) | — | READING | holder 그대로. 대기·전달 없이 바로 읽기 시작 (`read_started_at` 시작점) | REQUEST |
| T9 | RETURNING | `request_book` | 안 읽은 멤버 | — | READY_TO_PASS | pass_to=신청자 (반납 대신 바로 다음 사람) | REQUEST |
| T10 | READING / READY_TO_PASS / IN_TRANSIT | `request_book` | 안 읽은 멤버 | — | (그대로) | requests 추가 | REQUEST |
| T11 | READY_TO_PASS / RETURNING | `mark_sent` (0021, 여러 권) | 보유자 | — | IN_TRANSIT | pass_to 유지 | SEND |
| T12 | READY_TO_PASS / RETURNING / IN_TRANSIT | `mark_received` | pass_to 본인 | 받는 사람=owner, **주인의 requests 행 없음**(직접 신청 안 함), 남은 queue 없음. 주인이 읽었든 안 읽었든 (Lois 결정 2026-12-18) | AT_HOME | holder=owner, pass_to=null, reads 추가 없음 (안 읽은 주인은 T8b로 읽기 시작) | RECEIVE |
| T12b | IN_TRANSIT (보낸 반납) | `mark_received` | pass_to 본인 | 받는 사람=owner, 주인의 requests 행 없음, 그사이 신청한 사람(queue) 있음 | READY_TO_PASS | holder=owner, pass_to=queue 다음 사람 | RECEIVE |
| T13 | READY_TO_PASS / RETURNING / IN_TRANSIT | `mark_received` | pass_to 본인 | 그 외 (주인이 직접 신청해서 받으면 주인도 여기) | READING | holder=받는 사람, pass_to=null, requests에서 제거 (읽기 시작일은 RECEIVE 이벤트에서 계산) | RECEIVE |
| T14 | READY_TO_PASS / IN_TRANSIT | `cancel_request` | pass_to 본인 | 남은 queue 있음 | READY_TO_PASS | pass_to=새 queue[0] (양쪽 푸시) | CANCEL |
| T15 | READY_TO_PASS / IN_TRANSIT | `cancel_request` | pass_to 본인 | queue 없음, holder≠owner | HOLDING | pass_to=null | CANCEL |
| T16 | READY_TO_PASS / IN_TRANSIT | `cancel_request` | pass_to 본인 | queue 없음, holder=owner | AT_HOME | pass_to=null | CANCEL |
| T17 | 아무 상태 | `cancel_request` | 대기열 본인 (pass_to 아님) | — | (그대로) | requests 제거 | CANCEL |
| T18 | ARCHIVED 외 | `mark_read_separately` | 안 읽은 멤버 (보유자 아님) | 날짜 (기본 오늘) | (그대로) | reads(SEPARATE) 추가, 본인 requests 제거 | SEPARATE_READ |
| T18-as-passTo | READY_TO_PASS / IN_TRANSIT | `mark_read_separately` | pass_to 본인 | — | T14~16처럼 재계산 (READY_TO_PASS / HOLDING / AT_HOME) | requests 제거 + reads(SEPARATE) 추가 | CANCEL + SEPARATE_READ |
| T19 | AT_HOME / READING | `archive_book` | 주인 | **주인이 보유 중** (AT_HOME, 또는 주인이 보유한 READING) | ARCHIVED | 그 책의 requests 전부 삭제 (reads는 유지) | ARCHIVE |
| T20 | 아무 상태 | `force_transfer` (2단계) | 관리자 | — | READING (holder=to) | 대기열 무시 | FORCE_TRANSFER |
| T21 | 아무 상태 | `undo_event` (2단계) | 이벤트 actor 5초 내 / 관리자 | 그 뒤 다른 이벤트 없음 | payload 스냅샷 | 복원 | UNDO |

> T15: 받을 사람이 취소했고 대기자가 없으면, 보유자가 이미 다 읽은 상태이므로 HOLDING으로 간다. (기획안 v2에는 없던 경우. HOLDING 확정에 따른 자연스러운 결과라 이렇게 정함.)

**신청 불가 (`request_book`):** 이미 읽은 사람, 현재 보유자(주인이 AT_HOME에서 직접 읽는 T8b는 예외), 이미 대기열에 있거나 이미 pass_to인 사람, ARCHIVED 책, 같은 ISBN 다른 책 충돌(아래).
**주인도 자기 책 대기열에 들어갈 수 있다 (확정 2026-12-17).** 단 아직 안 읽은 경우만 (읽었으면 "이미 읽음"으로 막힘). 주인이 안 읽은 채 책이 돌아오는 길은 `LEND_FIRST` 등록(T2b).
**같은 ISBN (확정 2026-12-17):** 한 사람이 같은 ISBN의 다른 책(ARCHIVED 제외)을 이미 읽었거나, 보유 중이거나, 대기열·pass_to에 있으면 신청 차단 (`error.sameIsbnBusy`). ISBN이 null이면 비교하지 않는다. **신청에서만 검사** — 등록은 막지 않는다.
**분실·탈퇴:** 2단계로 미룸 (미확정).

**구현에서 정한 규칙 (2026-12-18, 설계 5.1):**
- pass_to로 정해진 사람의 `requests` 행은 **받을 때(T13)까지 남는다.** 대기 순번·다음 받을 사람 계산은 pass_to를 뺀다. pass_to가 취소하면(T14~16) 그 행을 지우고 재계산.
- **전달 중인 반납** (0021): RETURNING에서 [보냈어요]를 누르면 IN_TRANSIT이 되고, 받을 사람(주인)의 requests 행이 없는 것으로 반납과 구별한다. 이때 주인은 취소할 것이 없고(`notQueued`), 따로 읽었어요를 눌러도 재계산 없이 반납을 계속 받는다. 그사이 신청하면 T10처럼 대기열에 서고, 주인이 받으면 T12b.
- RETURNING 중 주인이 따로 읽었어요를 눌러도 pass_to(주인)·반납은 그대로 (재계산은 READY_TO_PASS/IN_TRANSIT일 때만). RETURNING 중 안 읽은 주인이 신청하면 이미 pass_to라 `alreadyQueued`.
- 보유자는 따로 읽었어요 불가 (`error.isHolder`; [다 읽었어요]를 씀).
- 모임에서 빼기는 주인이 보유 중일 때만, 빼면 requests 삭제. `update_finished_at`은 ARCHIVED 책에서도 허용(결산 기록).
- 완독일 규칙: 6장.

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
| 보유자 | [다 읽었어요] | (보낼 차례 표시) | (보관 중 표시) | (반납 차례 표시) | — (안 읽은 주인이면 아래 [읽고 싶어요] = T8b) |
| 받을 사람 | — | [받았어요] | — | [받았어요] (주인) | — |
| 주인 (보유자 아님) | — | — | **[돌려받기]** | — | — |
| 대기열에 있음 | [신청 취소] | [신청 취소] | — | — | — |
| 안 읽은 멤버 (보유자 제외, AT_HOME의 주인은 예외) | [읽고 싶어요] | [읽고 싶어요] | [읽고 싶어요] | [읽고 싶어요] | [읽고 싶어요] (LEND_FIRST 등으로 안 읽은 주인이 집에 갖고 있으면 이 버튼이 T8b = 바로 읽기 시작) |
| 안 읽은 멤버 (더보기, **보유자 제외**) | [따로 읽었어요] | 〃 | 〃 | 〃 | 〃 |
| 이미 읽은 멤버 | "읽은 책이에요 ✓" | 〃 | 〃 | 〃 | 〃 |
| 주인 (더보기) | [책 정보 수정] (+ 주인이 보유 중이면 [모임에서 빼기]) | [책 정보 수정] | [책 정보 수정] | [책 정보 수정] | [책 정보 수정] [모임에서 빼기] |

## 6. RPC 목록

| RPC (실제 시그니처) | 단계 | 호출 가능자 | 전이 |
|---|---|---|---|
| `register_book(p_isbn text, p_title text, p_author text, p_publisher text, p_cover_url text, p_owner_id uuid, p_mode register_mode) → bigint` | 1 | active (주인은 다른 active 멤버도 가능, 등록자=created_by) | T1, T2, T2b. `p_mode` null·`p_title` null/빈칸(공백 제거 후) → `error.badState`. 값 규칙(앞뒤 공백 제거 후): 제목 1~200자, 저자·출판사 100자 이하(빈칸은 null), 표지 null 또는 `https://`로 시작·500자 이하, ISBN null 또는 숫자 13자리. 어긋나면 `error.badBookInfo` (길이는 코드 포인트 기준)  **(0023)** `p_holder_id uuid default null, p_holder_done boolean default false` 추가: 주인 말고 다른 멤버가 지금 가졌으면 그 멤버가 보유자 — 다 읽음 → HOLDING(+그 사람 reads), 읽는 중 → READING. READ_NOW와 함께면 `error.badState`, 그 멤버가 active 아니면 `error.badHolder`. |
| `request_book(p_book_id bigint)` | 1 | 안 읽은 active | T7~T10, T8b |
| `cancel_request(p_book_id bigint)` | 1 | 본인 | T14~T17 |
| `finish_reading(p_book_id bigint, p_finished_on date default null)` | 1 | 보유자 | T3~T5 |
| `reclaim_book(p_book_id bigint)` | 1 | 주인 | T6 |
| `mark_received(p_book_ids bigint[])` | 1 | pass_to 본인 | T12, T13 (여러 권, id 순 잠금, 하나라도 실패하면 전부 취소) |
| `claim_book_enrichment(p_book_id bigint) → text` | (0024) | service_role (`enrich-book`) | 조건부 UPDATE로 `enrich_attempts+1`·`enrich_tried_at=now()`, ISBN 반환. ISBN 없음·완료·ARCHIVED·30회 이상·30초 안 재시도면 null |
| `save_book_enrichment(p_book_id bigint, p_kdc text, p_page_count int, p_keywords jsonb, p_raw jsonb, p_source text)` | (0024) | service_role | `kdc_code`·`page_count`는 비어 있을 때만 채움(제목·저자·표지 등은 안 건드림). `book_genres` depth 1(첫 글자)·depth 2(앞 두 글자, 세 자리 이상일 때만)를 `kdc_classes` 이름으로 upsert(이름표에 없으면 건너뜀). `book_keywords(source='library')` upsert(weight 갱신, member 행 그대로). KDC가 있으면 `enriched_at`(이미 있으면 유지), `enrich_last_error` 비움. `p_keywords` = `[{"word","weight"}]`. events 안 남김 |
| `fail_book_enrichment(p_book_id bigint, p_error text)` | (0024) | service_role | `enrich_last_error = left(p_error, 200)` |
| `retry_book_enrichment() → int` | (0024) | service_role(크론) | ISBN 있음·미완료·ARCHIVED 아님·시도 30회 미만·마지막 시도 20시간 이상 전인 책마다 `_dispatch_enrich`. 보낸 수 반환. pg_cron `book-enrich-retry` 매일 03:30 UTC |
| (내부) `_dispatch_enrich(p_book_id bigint)`, 트리거 `books_enrich_dispatch` | (0024) | 없음 | ISBN이 생기는 순간(INSERT 또는 null→값 UPDATE, ARCHIVED·완료 제외) vault `outbox_function_url`의 `/send-push`를 `/enrich-book`으로 바꿔 `net.http_post`(body `{bookId}`, 헤더 `x-outbox-secret`·`Authorization`). 값이 없거나 주소가 안 맞으면 조용히 건너뜀, 실패는 경고만 |
| `mark_read_separately(p_book_id bigint, p_finished_on date default null)` | 1 | 안 읽은 active (보유자 제외) | T18 |
| `update_book_info(p_book_id bigint, p_title text, p_author text, p_publisher text, p_cover_url text)` | 1 | 주인 | 제목·저자·출판사·표지 수정 (isbn·kdc는 못 고침). 앞뒤 공백 제거 후 검증: 제목 1~200자, 저자·출판사 100자 이하, 표지는 `https://`로 시작·500자 이하 (빈칸은 null). 어긋나면 `error.badBookInfo`, ARCHIVED → `error.archived`, 주인 아님 → `error.notOwner`. 바뀐 칸이 없으면 UPDATE·이벤트 없이 끝, 있으면 이벤트 EDIT (`changes: {칸: {before, after}}`) |
| `fill_book_info(p_book_id bigint, p_isbn text, p_publisher text, p_cover_url text)` | 1 | 주인 | 직접 입력해서 ISBN 없는 책에 검색 결과의 ISBN·출판사·표지를 채움 (2026-12-23). 제목·저자는 그대로, 빈 출판사·표지는 원래 값 유지. ISBN 13자리 숫자 필수, 표지 `https://`·500자 이하 → 어긋나면 `error.badBookInfo`. 이미 ISBN 있음 → `error.hasIsbn`, ARCHIVED → `error.archived`, 주인 아님 → `error.notOwner`. 이벤트 EDIT (`changes.isbn` 포함) |
| `update_finished_at(p_book_id bigint, p_finished_on date)` | 1 | 본인 reads 행 | finished_at_edited=true, 이벤트 EDIT. 날짜 null → `error.badState` |
| `archive_book(p_book_id bigint)` | 1 | 주인 | T19. 화면 이름은 **책 삭제**(숨기기, 기록은 남음). **(0023)** 배송 중(IN_TRANSIT·RETURNING)만 아니면 언제든, 신청은 함께 지움 |
| `set_book_holder(p_book_id bigint, p_holder_id uuid, p_holder_done boolean)` | 1 | 주인 | **(0023)** 지금 가진 사람 바로잡기. 배송 중이면 `error.badState`, 받을 차례인 사람(pass_to)으로는 `error.badState`, active 아니면 `error.badHolder`. 새 보유자가 다 읽었으면(이미 읽은 기록 포함) 대기열 첫 사람에게 보낼 차례(READY_TO_PASS)·없으면 HOLDING(주인이면 AT_HOME), 읽는 중이면 READING(pass_to 없음, 대기열 유지). 새 보유자의 신청은 지움. 이벤트 FORCE_TRANSFER(from 전 보유자, to 새 보유자) → 보낼 차례면 새 보유자에게 `book_requested` 알림 |
| `finish_onboarding()` | 1 | 본인 (pending·active) | `onboarded_at` 기록. 이미 했으면 그냥 끝(멱등). 본인이 pending이면 active 관리자 전원에게 `member_waiting` 알림. 그 외 status → `error.notActiveMember` |
| `approve_member(p_member_id uuid)` | 1 | 관리자 | pending → active, 이벤트 MEMBER_APPROVED, 본인에게 `member_approved` 알림. 관리자 아님 → `error.notAdmin`, 없는 멤버 → `error.notFound`, pending 아님 → `error.badState` |
| `save_shipping(p_recipient_name text, p_phone text, p_address text, p_address_detail text) → void` | 1 | 본인 | 배송 정보 upsert. 앞뒤 공백(스페이스·탭·줄바꿈·NBSP·전각 공백) 제거 후 검증, 어긋나면 `error.badShipping` |
| `clear_shipping() → void` | 1 | 본인 | 본인 배송 정보 삭제 |
| `admin_member_overview() → table(id, display_name, status, created_at, onboarded_at, installed_at, has_push, push_tested_at)` | 1 | 관리자 | 관리 화면용 멤버 현황 (생성순). **배송 정보는 포함하지 않음.** 관리자 아님 → `error.notAdmin` |
| `mark_sent(book_ids[])` | 1 | 보유자 | T11. 홈의 받는 사람별 묶음을 한 번에, 하나라도 안 되면 전부 취소 |
| `force_transfer(book_id, to_id)` | 2 | 관리자 | T20 |
| `reorder_queue(book_id, member_ids uuid[])` | 2 | 관리자 | REORDER |
| `undo_event(event_id)` | 2 | actor(5초)/관리자 | T21 |

**완독일 규칙** (`finish_reading`, `mark_read_separately`, `update_finished_at`): `p_finished_on`은 Asia/Seoul 기준 날짜. 오늘(또는 null) → `now()`, 지난 날짜 → 그날 12:00 (Asia/Seoul), 미래 → `error.futureDate`. 단 `update_finished_at`은 null을 오늘로 보지 않고 `error.badState`. 읽기 시작일보다 이른 날짜는 막지 않음.

**실패 키** (`raise exception ... message = '<키>'`, 키는 `apps/web/src/domain/types.ts`의 `FAIL_KEYS`와 같고 ko/en 사전에 있음):
`error.notActiveMember`, `error.notFound`, `error.notHolder`, `error.notReceiver`, `error.notOwner`, `error.notQueued`, `error.alreadyRead`, `error.alreadyQueued`, `error.isHolder`, `error.sameIsbnBusy`, `error.archived`, `error.badState`, `error.futureDate`, `error.ownerNotActive`, `error.notReader`, `error.notAdmin`, `error.badShipping`, `error.badBookInfo`.
검사 순서는 TS 도메인(`nextState`)과 같다: actor active → 책 존재 → 행동별 검사.

**발신함 내부 함수** (클라이언트에서 호출 불가 — `public·anon·authenticated`의 execute 회수):
| 함수 | 누가 부름 | 하는 일 |
|---|---|---|
| `_enqueue_push(p_recipient uuid, p_kind push_kind, p_params jsonb) → bigint` | RPC 안에서만 | `push_outbox`에 행 추가 (INSERT 트리거가 발송 시작) |
| `_dispatch_outbox(p_id bigint)` | 트리거, `retry_outbox` | Vault의 `outbox_function_url`·`outbox_secret`·`outbox_auth`를 읽어 `net.http_post`로 send-push 호출. body는 `{"outboxId": id}`뿐. Vault 값이 하나라도 없으면 조용히 끝남 |
| `_push_outbox_dispatch()` | `push_outbox` AFTER INSERT 트리거 | `_dispatch_outbox` 호출. 실패해도 원래 트랜잭션(승인 등)은 깨지 않고 경고만 |
| `claim_outbox(p_id bigint) → setof push_outbox` | send-push (service_role) | 조건부 UPDATE 한 번으로 행을 잡음: `send_after <= now()`, status가 pending/failed, `attempts < 3`, 만든 지 1일 안, 잡은 지 30초 지남. 잡으면 `attempts + 1` |
| `finish_outbox(p_id bigint, p_status outbox_status, p_error text default null)` | send-push (service_role) | 결과 기록 (`sent`면 `sent_at`). `last_error`에는 상태 코드 등만 |
| `retry_outbox() → int` | pg_cron `outbox-retry` (매 1분) | 먼저 만든 지 1일 넘은 pending/failed 행을 `skipped`(`last_error='expired'`)로 표시한 뒤, 잡을 수 있고 만든 지 30초 넘은 행을 다시 `_dispatch_outbox`. 보낸 건수 반환 |
| `send_reminders() → int` | pg_cron `reminders-daily` (매일 01:00 UTC = 10:00 KST), service_role | 아래 "리마인드 알림" 표대로 멈춘 책을 찾아 `_enqueue_push`하고 `book_reminders`에 남김. 넣은 수 반환. events 안 남김 (0026) |
| (크론) `cron-history-cleanup` | pg_cron 매일 03:15 UTC | `cron.job_run_details`에서 7일 지난 실행 기록 삭제 (1분 크론 기록이 무료 DB 용량을 채우지 않게) |
| `incoming_count(p_member uuid) → int` | send-push (service_role만) | 그 사람이 받을 책 수 = `pass_to_id`가 그 사람이고 상태가 `READY_TO_PASS`·`IN_TRANSIT`·`RETURNING`인 책 수. 알림 아이콘 숫자로 쓰임. 웹 `incomingCount`와 같은 사례 표로 테스트 |
| `_trim_ws(p text) → text` | `save_shipping` | 앞뒤 공백 제거. TS `normalizeShipping`과 같은 문자 집합 |
| `_events_push()` | `events` AFTER INSERT 트리거 `events_push` (0019) | 아래 "책 알림" 표대로 받는 사람을 골라 `_enqueue_push`. 실패해도 경고만 |

**책 알림** (0019 트리거 `events_push` → `_events_push()`). 책 RPC 본문은 고치지 않고, `events` 한 줄마다 아래 표대로 발신함에 넣는다.
받는 사람은 기록을 남긴 본인(`actor_id`) 제외, `status = 'active'` 멤버만, 한 기록에서 같은 사람에게 한 번만.
**알림 넣기에서 오류가 나도 RPC(책 버튼)는 성공한다** — 트리거가 예외를 잡아 `raise warning`만 남긴다.

| `push_kind` | 기록·조건 | 받는 사람 | params | 가는 곳 |
|---|---|---|---|---|
| `book_coming` | `FINISH`이고 `to_id` 있음 | `to_id` | from, title, book_id | `/` |
| 〃 | `CANCEL`이고 `payload.book.pass_to_id = actor_id`이고 `to_id` 있음 | `to_id` (새 받을 사람) | from, title, book_id | `/` |
| `book_receiver_changed` | 위 `CANCEL` 조건 | `from_id` (보유자) | to, title, book_id | `/` |
| `book_request_canceled` | `CANCEL`이고 `payload.book.pass_to_id = actor_id`이고 `to_id` 없음 | `from_id` | actor, title, book_id | `/` |
| `book_requested` | `REQUEST`이고 `to_id` 있고 `to_id ≠ from_id` | `from_id` | to, title, book_id | `/` |
| `book_received` | `RECEIVE` | `from_id` | to, title, book_id | `/books/{id}` |
| `book_reclaim` | `RECLAIM` | `from_id` | owner, title, book_id | `/` |
| `book_sent` | `SEND` | `to_id` | from, title, book_id | `/` |
| `book_sent_many` | `SEND` 여러 권 (같은 트랜잭션·같은 받는 사람) | `to_id` | from, title(첫 책), more(나머지 권수), book_id | `/` |
| `book_registered` | `REGISTER` | 활성 멤버 전원 | title, book_id | `/books/{id}` |

- `from`·`to`·`actor`·`owner`는 각각 `from_id`·`to_id`·`actor_id`·책 `owner_id` 멤버의 `display_name`. `title`은 트리거 순간의 `books.title`. `book_id`는 문자열. 배송 정보 등 개인정보는 넣지 않는다.
- 표에 없는 기록(`HOLD`, `SEPARATE_READ`, `ARCHIVE`, `EDIT`, `MEMBER_APPROVED` 등)과 조건에 안 맞는 경우는 알림 없음. 대기열 사람(받을 차례 아님)의 `CANCEL`은 `payload.book.pass_to_id ≠ actor_id`라서 알림 없음. `mark_read_separately`를 받을 차례인 사람이 누르면 `CANCEL` 줄대로 알림이 가고 `SEPARATE_READ`는 추가 알림이 없다.
- 검사: `supabase/tests/phase1_book_push.test.sql`.

**리마인드 알림** (0026 `send_reminders()`, 매일 10:00 KST. 설계 `docs/superpowers/specs/2026-12-23-reminders-design.md`).
일수 = Asia/Seoul 날짜로 `오늘 - state_since 날짜`. 책 하나당 한 번 실행에 최대 1개, 같은 `(book_id, kind, state_since)`에 최대 2번.

| `push_kind` | 책 상태·조건 | 받는 사람 | 1번째 | 2번째 | params | 가는 곳 |
|---|---|---|---|---|---|---|
| `remind_send` | `READY_TO_PASS` | 보유자 | 3일째 | 7일째 | to(pass_to 이름), title, book_id | `/` |
| `remind_return` | `RETURNING` | 보유자 | 3일째 | 7일째 | to(주인 이름), title, book_id | `/` |
| `remind_reading` | `READING` + 보유자 아닌 신청 1개 이상 | 보유자 | 21일째 | 28일째 | title, book_id, n(그 신청 수, 문자열) | `/books/{id}` |
| `remind_receive` | `IN_TRANSIT` | pass_to | 3일째 | 7일째 | title, book_id | `/` |

- 받는 사람이 `active`가 아니면 보내지도 기록하지도 않음 (활성이 되면 그다음 실행에 보냄). `remind_send`·`remind_return`은 pass_to도 `active`일 때만. ARCHIVED 등 표에 없는 상태는 대상 아님.
- 1번째: 기록이 없고 1번째 기준일 이상 (늦게 기준을 넘었으면 그때 1번째). 2번째: 1번째 기록의 `sent_at`이 이번 실행 시작보다 이전이고, 2번째 기록이 없고, 2번째 기준일 이상 → 1번째가 늦게 나가도 2번째는 다음 실행 이후.
- `remind_reading`은 기다리는 사람이 없으면 그날은 건너뜀 (1번째·2번째 모두).
- 발신함에서 구독이 없어 `skipped`가 돼도 보낸 것으로 친다. 넣기 실패는 책 단위로 경고만 남기고 다음 책으로.
- 검사: `supabase/tests/phase2_reminders.test.sql`.

공통: `security definer`, `set search_path = ''` (이름은 전부 `public.`으로 씀), 시작에 책 행 `for update` 잠금(`_lock_book`), 실패는 `raise exception using errcode = 'P0001', message = '<i18n 키>'` (화면에는 사전 문구로 번역, 코드 노출 금지).

## 7. RLS

| 테이블 | SELECT | INSERT/UPDATE/DELETE (클라이언트) |
|---|---|---|
| members | active 멤버는 전원 / pending은 자기 행만 (Realtime 적용) | 본인 `display_name`, `locale`, `installed_at`, `push_tested_at`만 UPDATE (컬럼 권한 + 정책). role/status/`onboarded_at` 변경 불가 |
| books, requests, reads, events | active 멤버만 | **전부 금지** → RPC로만 |
| book_genres, book_keywords | active 멤버만 | 금지 (enrich-book = service_role). 멤버 태그는 3단계 RPC |
| push_subscriptions | 본인 행 | 본인 행 INSERT/DELETE |
| member_shipping | 본인 + 그 멤버가 pass_to인 책(READY_TO_PASS·IN_TRANSIT·RETURNING)의 보유자(활성) — 0017 `member_shipping_select_sender` | **전부 금지** → `save_shipping`/`clear_shipping` RPC로만 |
| push_outbox | **아무도 못 봄** (anon·authenticated 권한 전부 회수) | 금지. service_role(send-push)만 select/update, 행 추가는 `_enqueue_push`로만 |
| book_reminders | **아무도 못 봄** (RLS 켜고 정책 없음, anon·authenticated 권한 회수) | 금지. 행 추가는 `send_reminders()`로만 (0026) |
| kdc_classes | 로그인 사용자 | 금지 |

**Realtime 발행** (`supabase_realtime`, RLS가 그대로 적용돼 active 멤버에게만 전달):
| 표 | 추가한 마이그레이션 | 용도 |
|---|---|---|
| members | 0011 | 승인 대기 화면이 바로 홈으로 |
| books | 0015 | 책장·책 상세 상태 변경 |
| requests | 0015 | 신청·대기열 변경 |
| reads | 0015 | 완독자·날짜 변경 |
| events | 0015 | 책 기록 |

- 헬퍼: `is_active_member()`, `is_admin()` — `security definer`, `stable`.
- 뷰는 전부 `with (security_invoker = true)`.
- pgTAP 필수 케이스(1단계-2 추가분): 남의 `member_shipping`은 안 보임 / 클라이언트 직접 INSERT·UPDATE 거부 / `push_outbox` 직접 select 거부 / 관리자 아닌 사람의 `approve_member`·`admin_member_overview` 거부.
- pgTAP 필수 케이스: pending은 books 0행 / 남의 push_subscriptions 안 보임 / 클라이언트 `update books` 거부 / 보유자 아닌 사람 `finish_reading` 거부 / 읽은 사람 `request_book` 거부 / 주인 아닌 사람 `reclaim_book` 거부.

## 8. 뷰
- `member_book_status` (security_invoker, ARCHIVED 책·active 아닌 멤버 제외): `book_id, member_id, relation, is_owner, is_read, queue_position, finished_at`.
  - `relation`: `READING` / `TO_SEND`(READY_TO_PASS·RETURNING 보유자) / `SENT`(IN_TRANSIT) / `HOLDING` / `SHELVED`(AT_HOME 보유자) / `TO_RECEIVE`(pass_to) / `READ_SEPARATELY` / `READ` / `WAITING` / `NONE`. 보유·pass_to가 읽은 여부보다 우선이라 `is_read`를 따로 낸다.
  - `queue_position`: WAITING 순번. **pass_to는 빼고** 센다 (`priority, requested_at` 순).
- 함수 `read_started_at(book_id, member_id) → timestamptz`: 3장 `reads` 주석의 계산 규칙. 따로 읽음(SEPARATE)이면 null.
- `monthly_reads`, `yearly_summary`, `book_yearly_stats`: 기획안 8장 그대로 (Asia/Seoul 기준).
- `monthly_genre_reads`: `book_genres.depth = 1`(KDC 류) 기준으로 변경.
- `member_keyword_reads`: 그대로.

## 9. 외부 데이터 흐름 (확정 API)
1. 등록 화면 검색 → Edge Function `book-search` `find` 모드 → 정보나루·국중도를 제목·저자로 동시에 검색해 하나의 목록으로 합침 (키는 서버에만, 응답에 `raw` 없음)
2. 사용자가 고르면 `register_book` (즉시 완료)
3. books에 ISBN이 생기면(INSERT 또는 null→값 UPDATE) 트리거 `books_enrich_dispatch`(0024)가 pg_net으로 `enrich-book` 호출 (Database Webhook 아님) → `claim_book_enrichment` → 외부 호출 → `save_book_enrichment`/`fail_book_enrichment`: 정보나루 상세(+키워드) → 부족하면 국중도 ISBN 서지로 보완 → `kdc_code`, `book_genres`, `book_keywords(library)`, `enriched_at`
4. 실패 시 `enriched_at` null 유지 → 하루 한 번(03:30 UTC) `retry_book_enrichment`가 재시도, 최대 30회. 쪽수·키워드만 얻고 KDC가 없으면 저장하되 완료로 안 쳐서 계속 재시도
5. 검색 결과에 없으면 직접 입력 (제목·저자), 장르 "미분류", 주인이 KDC 류를 직접 고를 수 있음
- 정확한 응답 필드명은 0단계에서 실제 호출로 확인 후 이 절을 갱신.

**0단계 확인 메모 (2026-12-16, 키 발급 전 문서 확인)**
- 정보나루 검색 파라미터는 문서상 `keyword` (`title` 아님). `pageNo`, `pageSize` 사용. 엔드포인트는 문서 예시대로 `http://data4library.kr/api/...`, JSON은 `format=json`.
- `srchDtlList`, `keywordList` 경로·파라미터(`isbn13`, `loaninfoYN`, `additionalYN`)는 문서와 일치.
- 정보나루 응답 필드명은 공식 페이지에 없음 → `fixtures/`는 가정. 실제 응답으로 교체 필요 (E2~E7).
- 국중도 `https://www.nl.go.kr/seoji/SearchApi.do` 파라미터(`cert_key`, `result_style`, `page_no`, `page_size`, `isbn`)와 출력 필드명(TITLE, AUTHOR, EA_ISBN, KDC, PAGE, PUBLISH_PREDATE, TITLE_URL 등)은 공식 문서로 확인. 최상위 `docs[]` 배열 구조는 미확인.
- 키 없는 환경에서 `book-search`는 `500 server_misconfigured`.
