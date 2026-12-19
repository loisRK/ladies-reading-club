# 1단계-2 로그인 승인·온보딩 설계 (화면 A/A'/B/C · 나 · 관리 · 배송 정보 · 알림 발신함)

- 날짜: 2026-12-20
- 상태: 초안 (Lois 승인 대기)
- 관련: `CLAUDE.md`, `교환독서앱_기획안.md` 4장·6.8·7장, `docs/db-schema.md` 3·6·7장, `교환독서_화면시안_v1.1.html`
- 브랜치: `feat/phase1-onboarding`

## 1. 왜 만드나
1단계 MVP 다섯 덩어리 중 두 번째다 (1. 책 규칙 — 완료, PR #3).
친구들은 개발을 모른다. 인스타 DM으로 링크만 받고도 **아이콘 설치 → 로그인 → 알림 켜기 → 승인**까지 혼자 끝낼 수 있어야 한다. 한 명이라도 막히면 그 친구는 알림을 못 받고 모임이 굴러가지 않는다 (기획안 4장).
덤으로, 책을 보낼 때 필요한 **배송 정보**를 여기서 받는다. 보여 주는 쪽(홈의 보낼 책 카드)은 3번 덩어리에서 만든다.

## 2. 목표 / 비목표 / 실패 조건
**목표**
- 링크를 연 곳에 맞는 화면이 뜬다: 인앱 브라우저 → A, iOS 비 Safari → A', iOS Safari → B, 홈 화면 앱 → C, 안드로이드·PC → 바로 로그인 (기획안 4.1).
- 화면 C: 환영 → 로그인 → 이름 → 알림 켜기 → 배송 정보(건너뛰기 가능) → 승인 대기 → (승인되면) 홈.
- Lois(관리자)가 앱의 **관리** 화면에서 승인한다. 새 멤버가 기다리면 Lois에게, 승인되면 그 친구에게 알림이 간다.
- **나** 화면에서 이름 변경, 알림 상태 + [테스트 알림], 배송 정보 보기·고치기, 로그아웃.
- 알림은 **발신함(outbox) 방식**으로 보낸다. 상태 변경과 "보낼 알림" 기록이 한 트랜잭션에 묶이고, DB가 발송을 맡는다. 3번 덩어리의 책 알림도 같은 길을 쓴다.
- 승인되는 순간 기다리던 친구 화면이 저절로 홈으로 넘어가고, 관리 화면 목록도 바로 바뀐다 (Realtime).

**비목표**
- [거절] 기능 (Lois 결정 2026-12-20: 필요 없음). 모르는 사람이 가입하면 pending으로 남고 아무것도 못 본다.
- 관리자 여러 명, 관리자 지정 화면. 관리자는 Lois 한 명 (`role = 'admin'`은 DB에서 직접 지정).
- 배송 정보를 **보내는 사람에게 보여 주는 것** → 3번 덩어리 (보낼 책 카드 + [주소 복사]). 이번엔 저장과 본인 열람·수정만.
- 책 관련 알림 (READY_TO_PASS 등) → 3번. 이번엔 발신함 구조와 알림 2종만.
- 5초 지연 발송(되돌리기) → 미확정. 다만 발신함에 `send_after` 칸을 미리 둔다.
- 주소 검색 기능, 전화번호 형식 검사(국가별).
- 탈퇴·분실 규칙 (2단계).

**실패 조건**
- pending 멤버가 책·다른 멤버 정보·다른 사람 배송 정보를 하나라도 본다.
- 본인이 아닌 사람(관리자 포함)이 배송 정보를 읽거나 바꾼다. (보내는 사람 열람은 3번에서 따로 연다)
- 승인은 됐는데 알림 요청 기록이 없다 (트랜잭션이 갈라짐).
- 화면 어디에든 "웹앱, PWA, 브라우저, 캐시, 권한, 서버, 에러 코드" 같은 말이 나온다.
- 화면 B(Safari)에서 로그인 버튼이 보인다 (Safari와 홈 화면 앱은 로그인이 따로라서, 로그인은 반드시 앱 안에서).
- 발신함 호출용 비밀 값이 저장소·마이그레이션·클라이언트 번들에 들어간다.

## 3. 접근 방식 (알림을 어디서 보내나)
| 안 | 내용 | 장단점 |
|---|---|---|
| A. 앱이 직접 발송 요청 | RPC로 상태를 바꾼 뒤 앱이 `send-push`를 이어서 호출 | 가장 단순. 그 사이 앱이 닫히거나 인터넷이 끊기면 알림이 빠지고 기록도 없음. 지연 발송은 앱이 켜져 있어야 함 |
| **B. 발신함 + DB가 발송 (선택)** | RPC가 상태 변경과 함께 `push_outbox`에 한 줄을 같은 트랜잭션으로 적고, DB(`pg_net`)가 `send-push`를 호출 | 알림 요청이 절대 안 빠지고, 실패가 표에 남아 재시도 가능. 지연 발송은 `send_after` 칸으로. 처음 구성(pg_net, Vault 비밀 값, 재시도)이 늘어남 |
| C. Supabase Database Webhooks | 표 변경 시 Supabase가 함수 호출 | 대시보드 설정이라 마이그레이션·코드에 안 남음(IaC와 어긋남), 재시도·지연 제어가 어려움 |

**Lois가 B를 선택함 (2026-12-20).** 3번 덩어리에서 책 알림이 10여 종으로 늘고, 미확정인 되돌리기(5초 지연)도 이 구조로 풀 수 있어서다.

## 4. Lois가 정한 것 (2026-12-20)
- 배송 정보 항목: **받는 사람 이름 + 전화번호 + 주소**. 받는 사람 이름은 표시 이름과 **따로** 적는다 (본가 가족이 받을 수 있음).
- 전화번호는 **해외 번호(+852, +1 등)도** 받는다.
- 주소는 서울 본가 주소지만 **막지 않고 안내만**: "본가 주소를 적어 주세요".
- [거절] 없음.
- 알림은 발신함 방식 (3장).
- (이미 확정, CLAUDE.md) 배송 정보는 선택 입력. 열람은 본인 + "나에게 책을 보내야 하는 사람(그 책의 보유자, 내가 pass_to일 동안)". 입력은 온보딩·나, 표시는 3번.

## 5. 화면과 흐름
### 5.1 입구 판정 (순수 함수, `apps/web/src/onboarding/`)
앱을 열 때마다 아래 입력으로 갈 화면을 하나 정한다. 테스트로 모든 갈래를 덮는다.
- 입력: `Env`(기존 `detectEnv`), 로그인 여부, 내 `members` 행(status, display_name 확정 여부, `onboarded_at`), 알림 구독 여부
- 출력(예): `A` / `A_PRIME` / `B` / `LOGIN` / `ONBOARD_NAME` / `ONBOARD_PUSH` / `ONBOARD_SHIPPING` / `WAITING` / `APP`
- 규칙 요지 (위에서부터 먼저 맞는 갈래로)
  - **active면 `onboarded_at`과 상관없이 앱으로** 간다. 온보딩이 끝나기 전에 승인된 사람은 배송 정보를 **나** 화면에서 입력한다 **[내 판단]**.
  - 홈 화면 앱이 아니면 기존 `onboardingScreen` 갈래 (A, A', B). 안드로이드·PC는 바로 로그인 흐름 (설치 안내는 한 줄).
  - "추가하지 않고 그냥 볼게요"를 누른 iOS Safari 사용자는 앱 흐름으로 들어가되 상단에 "알림을 받으려면 홈 화면에 추가해 주세요" 배너 (기획안 4.3-6). 이 선택은 기기에 저장(localStorage).
  - 로그인 안 됨 → 환영 + 로그인.
  - 로그인 됨, `onboarded_at` 없음 → 이름 → 알림 → 배송 정보 순서로. 중간에 앱을 닫았다 열면 **이름 단계부터** 다시 보여 주되, 이미 한 단계는 값이 채워진 채로 [다음]만 누르면 되게.
  - `onboarded_at` 있음 + pending → 승인 대기.
  - active → 앱 (이번 덩어리에선 홈은 자리만; 3번에서 채움).
- iOS 버전: 0단계에서 Safari UA의 `OS 18_7`이 실제 버전과 상관없이 고정된다는 걸 확인했다. `detectIosVersion`이 **`Version/` 값을 먼저** 보도록 고친다 (테스트 픽스처 추가). iOS 16.4 미만 안내(기획안 4.1-⑥)와 화면 B 그림 세트 선택에 쓴다.

### 5.2 화면 A / A' (기획안 4.2 그대로, 한 가지 예외)
- **[Safari로 열기]**(`x-safari-https://`)는 실기기 검증(체크리스트 D2)이 아직이다. 버튼은 만들되 **설정 상수로 꺼 둔 채** 출시하고, D2 통과 시 켠다. 기본 순서는 방법 2(메뉴로 열기 그림) → 방법 3([주소 복사하기]).
- 인앱 이름(인스타/카톡/페북/라인)에 따라 문구만 바뀐다. 메뉴 문구는 D3 결과가 나오면 그림·문구에 반영 (그 전엔 기획안 문구).
- A'(iOS 크롬·파이어폭스 등)은 방법 3만.

### 5.3 화면 B (기획안 4.3 그대로)
- 4단계 그림, 하단 화살표, "공유 버튼이 안 보여요" 펼치기, "추가하지 않고 그냥 볼게요".
- 그림 세트 2종(하단 툴바형 / `···` 메뉴형)은 iOS 버전(5.1)으로 고른다. **어느 버전부터 `···`형인지**는 체크리스트 A4 기록으로 정하고, 기록 전엔 iOS 26 이상을 `···`형으로 둔다 **[내 판단]**.
- 로그인 버튼 없음.
- 그림은 SVG 일러스트 (`apps/web/public/onboarding/`). 미확정 항목 "iOS 홈 화면 추가 안내 그림 세트"는 이번에 **간단한 1차 그림**으로 만들고 Lois가 실기기에서 보고 고친다.

### 5.4 화면 C (홈 화면 앱)
1. **환영:** 제목 + 이 앱이 해 주는 것 3줄 (기획안 4.4-1).
2. **로그인:** [Google로 계속하기] + 작게 "이메일로 코드 받기" (6자리). 0단계 `lib/auth.ts` 재사용.
3. **이름:** "친구들한테 보일 이름을 정해주세요". Google 이름이 기본값 (가입 트리거가 이미 채움). 1~20자.
4. **알림 켜기:** [알림 켜기] → 기존 구독 흐름. 거부하면 "설정 → 알림 → 교환독서에서 켤 수 있어요" 안내 그림 + [다음]으로 넘어갈 수 있음 (알림 없이도 앱은 쓰게). 켰으면 바로 테스트 알림 한 번 + "알림 왔나요? [받았어요]" (`markPushReceived` 재사용) — 이 확인은 건너뛸 수 있다.
5. **배송 정보:** 6장 입력 폼. 위에 한 줄 "책을 받을 때 필요해요. 나에게 책을 보낼 친구만 볼 수 있어요." [저장하고 다음] / [나중에 할게요].
6. **승인 대기:** "거의 다 됐어요! 승인되면 바로 시작할 수 있어요." 이 화면에서 할 수 있는 것: [테스트 알림 보내기], [배송 정보 고치기], 이름 바꾸기, 로그아웃 (= **나** 화면의 축소판). 책장·현황은 보이지 않는다 (RLS가 이미 막음).
   - 5단계를 마치는 순간(저장이든 나중에든) RPC `finish_onboarding()` 호출 → `onboarded_at` 기록 + 관리자에게 "새 멤버" 알림 (7장). **한 멤버당 한 번만** 알림이 간다.
   - 승인되면 Realtime으로 내 `members` 행 변경을 받아 바로 홈으로.
   - 대기 문구에 관리자 이름은 넣지 않는다 (pending은 다른 멤버 행을 못 봄) **[내 판단]**.

```
[인스타에서 링크] → A: Safari로 열어 주세요
[Safari]          → B: 홈 화면에 추가 (1→2→3→4 그림)
[아이콘]          → C: 환영 → 로그인 → 이름 → 알림 → 배송(건너뛰기) → 승인 대기
                                                  🔔 Lois에게 "새 멤버가 기다려요"
[Lois 승인]       → 🔔 친구에게 "승인됐어요!" → 홈
```

### 5.5 나 (active 멤버)
- 이름 변경
- 알림: 상태(켜짐/꺼짐/이 기기에서 못 받음) + [알림 켜기] 또는 [테스트 알림 보내기] + [받았어요]
- 배송 정보: 입력돼 있으면 요약(받는 사람·전화·주소) + [고치기] / [지우기], 없으면 [입력하기]
- 로그아웃
- 관리자에게만 [관리] 진입

### 5.6 관리 (관리자만, 기획안 4.5·4.6)
- **승인 대기**: pending 중 `onboarded_at` 있는 사람 (이름, 가입일) + [승인]. `onboarded_at` 없는 pending은 "아직 가입 중" 회색으로 아래에 (승인 버튼은 보이되 경고 한 줄: "아직 알림 설정을 안 했어요") **[내 판단]**.
- **설치 상태**: 멤버마다 홈 화면 앱 접속(`installed_at`) ✅ / 알림 켬(구독 1개 이상) ✅ / 테스트 알림 받음(`push_tested_at`) ✅.
- **[초대 메시지 복사]**: 기획안 4.5 템플릿, 링크는 현재 주소(`location.origin`). 문구는 i18n 사전 (ko/en).
- 승인 즉시 목록이 바뀐다 (Realtime 또는 승인 후 다시 불러오기).

## 6. 배송 정보
### 6.1 입력 폼
| 칸 | 필수 | 규칙 |
|---|---|---|
| 받는 사람 | 저장 시 필수 | 1~30자, 앞뒤 공백 제거 |
| 전화번호 | 저장 시 필수 | 숫자·`+`·`-`·공백·괄호만, 숫자 7~15개. 국가별 형식 검사 없음. iOS 키보드는 `inputmode="tel"` |
| 주소 | 저장 시 필수 | 1~200자. 안내문 "본가 주소를 적어 주세요" (placeholder 예: "서울 마포구 ○○로 12") |
| 상세 주소 | 선택 | 0~100자 (동·호수) |

- 배송 정보 전체는 **선택**이지만, 저장할 땐 위 세 칸이 다 있어야 한다 (반쪽짜리 주소 방지) **[내 판단]**.
- 서울 여부는 검사하지 않는다 (Lois 결정).
- 원칙 4(타이핑은 책 검색할 때만)의 예외다. 배송 정보는 대신 **한 번만** 묻고, 온보딩에서 건너뛸 수 있게 한다.

### 6.2 DB
```sql
create table public.member_shipping (
  member_id      uuid primary key references public.members(id) on delete cascade,
  recipient_name text not null check (char_length(recipient_name) between 1 and 30),
  phone          text not null check (phone ~ '^[0-9+()\- ]+$'
                                      and char_length(regexp_replace(phone, '[^0-9]', '', 'g')) between 7 and 15),
  address        text not null check (char_length(address) between 1 and 200),
  address_detail text check (address_detail is null or char_length(address_detail) <= 100),
  updated_at     timestamptz not null default now()
);
```
- RLS 켜고, **본인 행 SELECT만** 정책으로 연다. 클라이언트 INSERT/UPDATE/DELETE 권한 없음 → RPC로만:
  - `save_shipping(p_recipient_name, p_phone, p_address, p_address_detail)` — 본인 행 upsert. 값 정리(trim)·검증 후 실패 시 `error.badShipping`.
  - `clear_shipping()` — 본인 행 삭제.
  - pending도 호출 가능 (온보딩 중에 입력하므로). 인증 안 된 호출은 거부.
- 관리자 포함 **본인 외 누구도** 이번엔 못 읽는다. 3번에서 "보내는 사람" 열람용 RPC(`get_recipient_shipping(book_id)` 같은 것)를 따로 만든다.
- 이벤트(events)에는 배송 정보를 남기지 않는다 (events는 책 이벤트, 그리고 개인정보를 append-only 로그에 남기지 않기 위해).

## 7. 알림 발신함
### 7.1 표
```sql
create type public.push_kind as enum ('member_waiting', 'member_approved');  -- 3번에서 책 알림 추가
create type public.outbox_status as enum ('pending', 'sent', 'failed', 'skipped');

create table public.push_outbox (
  id           bigint generated always as identity primary key,
  recipient_id uuid not null references public.members(id) on delete cascade,
  kind         public.push_kind not null,
  params       jsonb not null default '{}',   -- 문구에 넣을 값 (예: {"name": "모모"}). 배송 정보 등 개인정보 금지
  send_after   timestamptz not null default now(),  -- 되돌리기(5초) 대비. 이번엔 항상 now()
  status       public.outbox_status not null default 'pending',
  attempts     int not null default 0,
  last_error   text,
  created_at   timestamptz not null default now(),
  sent_at      timestamptz
);
```
- 클라이언트(anon, authenticated)는 이 표에 **아무 권한도 없다**. RPC 안에서만 적는다 (내부 함수 `_enqueue_push(recipient, kind, params)`).
- 문구는 DB에 저장하지 않고, 보낼 때 **받는 사람의 `locale`**로 `send-push`가 만든다 (`_shared/push-i18n.ts`에 kind 추가).

### 7.2 발송 경로
1. RPC가 `push_outbox`에 행을 넣는다 (상태 변경과 같은 트랜잭션).
2. `AFTER INSERT` 트리거가 `pg_net`으로 `send-push`를 비동기 호출한다 (`{"outboxId": <id>}`). pg_net 요청은 트랜잭션이 커밋된 뒤에 나가므로, 롤백되면 호출도 안 나간다.
3. `send-push`는 새 요청 형식(발신함)을 받는다:
   - 인증: 요청 헤더의 공유 비밀 값을 Edge Function 환경변수와 비교 (`OUTBOX_SECRET` 같은 이름). DB 쪽 비밀 값은 **Supabase Vault**에 두고 트리거가 읽는다. 둘 다 저장소에 넣지 않는다.
   - service_role로 그 행을 잡는다. 잡는 조건: `send_after <= now()`이고 (`status = 'pending'` 또는 `status = 'failed'`)이고 `attempts < 3`. 조건부 UPDATE(`attempts = attempts + 1 ... where id = $1 and <조건> returning *`) 한 번으로 잡아서, 동시에 두 번 호출돼도 한 번만 처리된다. 이를 위해 `push_outbox`에 `claimed_at` 칸을 두고, 잡은 지 30초 안의 행은 다시 잡지 않는다 (계획 단계에서 보강).
   - 받는 사람이 구독이 없으면 `skipped`, 하나라도 성공하면 `sent`, 전부 실패하면 `failed` + `last_error`(상태 코드 등, 개인정보 없이).
   - 기존 `410/404 → 구독 삭제` 처리는 그대로.
   - 기존 테스트 알림 요청(사용자 JWT, `kind: 'test'`)은 **그대로 유지** (0단계 점검 페이지·나 화면에서 씀). 테스트 알림은 발신함을 거치지 않는다 **[내 판단]**: 본인이 눌러 본인에게 바로 가는 것이라 빠져도 본인이 바로 안다.
4. 재시도: `pg_cron`으로 1분마다, 위 "잡는 조건"에 맞으면서 `created_at`이 30초 넘게 지난 행을 다시 호출한다 (처리 중 멈춰 `pending`에 남은 행도 포함 — `attempts`가 이미 올라가 있으므로 3회 상한에 함께 센다). `attempts`가 3이 되면 더 이상 잡히지 않고 `failed`로 남는다 (관리 화면 노출은 비목표, SQL로 조회) **[내 판단]**.
5. 알림 탭 시 이동: `member_waiting` → `/admin`, `member_approved` → `/`.

### 7.3 이번 알림 2종
| kind | 언제 | 받는 사람 | ko | en |
|---|---|---|---|---|
| `member_waiting` | `finish_onboarding()` 처음 호출 | active 관리자 전원 (지금은 Lois) | 🙋 {name}님이 승인을 기다려요 | 🙋 {name} is waiting to join |
| `member_approved` | `approve_member()` | 승인된 멤버 | 승인됐어요! 지금 바로 둘러보세요 📚 | You're in! Take a look around 📚 |

문구는 빌더가 다듬어도 된다 (원칙 1 지킬 것).

## 8. RPC (이번 덩어리)
공통: `security definer`, `set search_path = ''`, 실패는 `raise exception using errcode = 'P0001', message = '<i18n 키>'`.

| RPC | 호출 가능자 | 하는 일 |
|---|---|---|
| `finish_onboarding()` | 로그인한 본인 (pending/active) | `onboarded_at`이 비어 있을 때만 채운다. 그때 **본인이 pending이면** 관리자들에게 `member_waiting` 적재 (active면 알림 없음). 이미 있으면 아무것도 안 함 (멱등) |
| `approve_member(p_member_id uuid)` | 관리자 | 대상 행 `for update` 잠금 → pending이 아니면 `error.badState` → `status = 'active'` → `member_approved` 적재 |
| `save_shipping(...)`, `clear_shipping()` | 로그인한 본인 | 6.2 |
| `admin_member_overview()` | 관리자 | 멤버별 `id, display_name, status, created_at, onboarded_at, installed_at, has_push(bool), push_tested_at`. 배송 정보는 **포함 안 함** |

- `members`에 `onboarded_at timestamptz` 칸 추가. 클라이언트 직접 UPDATE 권한은 주지 않는다 (RPC로만). 마이그레이션에서 **기존 active 행은 `onboarded_at = created_at`으로 채운다** (운영 DB의 Lois 계정) **[내 판단]**.
- `approve_member`는 `events`에 `type = 'MEMBER_APPROVED'`, `book_id = null`, `actor_id = 관리자`, `to_id = 승인된 멤버`로 한 줄 남긴다 (0005에서 이미 `book_id` nullable, 타입 목록에 포함). 같은 트랜잭션.
- 새 실패 키: `error.notAdmin`, `error.badShipping` (+ 기존 `error.badState`, `error.notFound`). ko/en 사전에 추가.
- Realtime: `members` 표를 Realtime publication에 넣는다. RLS가 그대로 적용되므로 pending은 자기 행 변경만 받는다.

## 9. 프론트 구성
- **React Router** 추가 (`/`, `/me`, `/admin`, `/check`는 유지). 입구 판정(5.1) 결과로 화면을 고르고, active가 아니면 `/me`·`/admin` 접근도 입구 판정으로 돌려보낸다.
- **TanStack Query** 도입 (CLAUDE.md 스택). 내 멤버 행, 관리 목록, 배송 정보 조회에 쓰고, Realtime 이벤트로 무효화.
- 문구는 전부 `src/i18n/{ko,en}.ts` 키. 색·간격은 `tokens.css` 변수. 375px, 터치 44px.
- 0단계 점검 페이지(`/check`)는 그대로 둔다.

## 10. 테스트
- **vitest**: 입구 판정 함수의 모든 갈래(인앱/A'/B/그냥 볼게요/로그인 전/각 온보딩 단계/대기/active), `detectIosVersion`의 `Version/` 우선 픽스처, 배송 정보 입력 검증(DB check와 같은 규칙 — 경계값 표 하나로 양쪽 테스트), 화면 C 단계 이동, 관리 화면 승인 버튼 노출, i18n ko/en 키 일치(기존 테스트).
- **pgTAP**:
  - `member_shipping`: 본인만 SELECT, 남의 행 0행, 관리자도 0행, 클라이언트 INSERT/UPDATE/DELETE 거부, `save_shipping` 검증 실패 → `error.badShipping`, 인증 없는 호출 거부.
  - `push_outbox`: authenticated가 SELECT/INSERT 모두 거부.
  - `finish_onboarding`: pending의 첫 호출에 관리자 수만큼 행 적재, 두 번째 호출은 0행, active가 호출하면 0행.
  - 발신함 잡기 조건: `attempts = 3`인 행은 다시 안 잡힘, `sent`·`skipped`는 안 잡힘.
  - `approve_member`: 관리자 아닌 사람 → `error.notAdmin`, pending 아닌 대상 → `error.badState`, 성공 시 status 변경 + `MEMBER_APPROVED` 이벤트 + 발신함 행 1개가 **같은 트랜잭션**.
  - `admin_member_overview`: 관리자 아닌 사람 거부, 배송 정보 칸 없음.
  - 트리거: 행 적재 시 `net.http_request_queue`에 요청이 생기는지 (로컬 Supabase에서 확인 가능하면).
- **Deno 테스트** (`supabase/functions/_shared`): 발신함 요청 파싱, 비밀 값 비교, 결과 → status 결정, push-i18n 새 kind.
- 실기기: 체크리스트에 "온보딩 처음부터 끝까지(새 계정)", "승인 알림 수신", "대기 화면이 승인 즉시 홈으로" 항목 추가.

## 11. 배포 (Lois 확인 후)
- 운영 DB 마이그레이션, `pg_net`·`pg_cron` 확장 켜기, Vault에 비밀 값 넣기, Edge Function 환경변수 추가, `send-push` 재배포는 **Lois 확인을 받고** 진행한다 (CLAUDE.md).
- Lois 계정의 `role = 'admin'`이 운영 DB에 이미 되어 있는지 배포 전에 확인.

## 12. 빌더에게 맡기는 것
- 화면별 세부 배치·문구 다듬기 (시안 v1.1 스타일, 원칙 1 준수)
- SVG 그림 1차본
- `send-push` 내부 구조(요청 종류 분기 방식), 재시도 SQL 세부
- 입구 판정 출력 이름

## 13. 끝났다고 말하는 기준
- `npm test`, `npm run typecheck`, `npm run lint`, `supabase db reset && supabase test db`, Deno 테스트 전부 통과
- `supabase gen types` 결과 최신
- 로컬에서 새 계정으로 온보딩 → 관리자 승인 → 알림 발신함 행이 `sent`(또는 구독 없으면 `skipped`)까지 확인
- `docs/db-schema.md` (테이블·RPC·RLS 표)와 CLAUDE.md 필요한 부분 갱신
