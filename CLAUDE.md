# CLAUDE.md — 교환독서 (ladies-reading-club)

친구 5명(전원 아이폰, 전원 비개발자)이 실물 책을 릴레이로 돌려 읽는 모임의 **현황판 앱**.
홈 화면에 추가하는 웹앱(PWA). 무료 운영. 만드는 사람의 DevOps 포트폴리오 겸용.

## 기준 문서 (충돌하면 위가 이김)
1. 이 파일 (CLAUDE.md)
2. `docs/db-schema.md` — 테이블, RLS, RPC, 책 상태 전이표
3. `docs/phase0-checklist.md` — 실기기 검증 결과 (여기서 바뀐 결정은 이 파일에도 반영)
4. `교환독서앱_기획안.md` (v2) — 배경·화면·푸시 문구. **책 정보 API 부분은 낡음** (아래 "확정 결정" 참고)
5. `교환독서_화면시안_v1.1.html` — 화면 시안. 색·글꼴·간격은 여기서 가져옴
6. `DESIGN-discord.md` — 시안의 참고 디자인 언어

## 개발 흐름 (superpowers)
- 새 기능 개발은 superpowers 흐름으로: **brainstorming → writing-plans → test-driven-development → subagent-driven-development → verification-before-completion → finishing-a-development-branch**.
- 계획 문서는 `docs/plans/YYYY-MM-DD-<주제>.md` 에 저장. 단계별 작업 목록은 따로 만들지 않고 이 계획 문서가 대신함.
- 테스트 먼저 쓰고(RED), 실패 확인, 최소 구현(GREEN), 정리(REFACTOR). 테스트 없이 도메인 코드 금지.
- 작업은 기능 브랜치에서. main 직접 push 금지.
- **작은 수정은 설계·계획 절차 생략** (2026-12-22 Lois 확정): 문구, 여백·레이아웃, 화면 버그는 기능 브랜치에서 바로 고치고 테스트·lint·빌드 통과 확인 후 진행. 테스트로 잡을 수 있는 버그는 테스트 먼저.
- **웹 화면 변경은 확인 없이 push → PR → CI 통과 → merge(웹 자동 배포)까지 진행** (2026-12-22 Lois 확정). 끝나고 무엇을 바꿨는지 보고.
- **아래는 여전히 반드시 Lois에게 먼저 확인:** 운영 DB 반영(`db push --remote`), Edge Function 배포, 운영 데이터 삭제·초기화, 시크릿·설정 변경, 큰 설계 결정(새 기능의 설계 승인), force push.
- 실기기 화면 문제는 Lois가 캡처를 **채팅에 바로 붙여 넣음** (다운로드 폴더 파일은 macOS 보호로 못 읽음).

## 확정 결정 (2026-12-16 Lois 확정, 기획안 v2에 아직 미반영)
- 책 정보 API: **도서관 정보나루(메인: 검색·상세·키워드) + 국립중앙도서관 ISBN 서지(보조: KDC·보완)**.
  알라딘(2026-10 종료)·카카오(2027 종료)·네이버(신규 막힘)는 **쓰지 않음**. 코드·문서에 알라딘/카카오 흔적 남기지 말 것.
- 장르: **KDC 기반** (대분류 류 → 강). 키워드: 정보나루 키워드 + 멤버 태그.
- 다 읽었는데 대기자가 없으면 **바로 반납하지 않고 마지막 사람이 보관** → `HOLDING` 상태. 주인에게 [돌려받기] 버튼.
- 표지 사진 직접 찍기: 하지 않음.
- 언어: **한/영. 폰 언어(navigator.language)를 따라감.** 한국어가 기본.
- (2026-12-18) 주인도 자기 책 대기열에 들어갈 수 있음 (아직 안 읽은 경우만).
- (2026-12-18) 읽기 시작일은 저장하지 않고 events(RECEIVE/REGISTER/T8b REQUEST)에서 계산 (`reads.started_at` 없음).
- (2026-12-18) 같은 ISBN 책이 여러 권이면 한 사람이 둘 다 신청하지 못하게 차단 (신청에서만 검사, 등록은 허용).
- (2026-12-18) 책 등록 선택지는 3가지: 지금 읽을래요(READ_NOW) / 이미 읽었어요(ALREADY_READ) / 안 읽었지만 먼저 빌려줄래요(LEND_FIRST).
- 배송 주소: 멤버가 앱에서 직접 입력 (선택). 보내는 사람만 봄 → 보안·개인정보 절. 입력은 1단계-2(온보딩·나), 표시는 1단계-3(홈의 보낼 책 카드 + [주소 복사]). (2026-12-18)
- (2026-12-20) 배송 정보 = 받는 사람 이름(표시 이름과 별도) + 전화번호(해외 번호 허용) + 주소(본가 주소 안내만, 서울 여부 검사 안 함) + 상세 주소(선택).
- (2026-12-20) 알림은 발신함(`push_outbox`) → pg_net → `send-push`, pg_cron 1분 재시도 최대 3회.
- (2026-12-20) 가입 [거절] 기능 없음.
- (2026-12-21) 로그인은 **구글만**. 이메일 코드 로그인은 화면에서 숨김 — 커스텀 SMTP 없이는 메일 템플릿에 코드(`{{ .Token }}`)를 넣을 수 없음. `lib/auth`의 이메일 함수와 i18n 키는 되살릴 때를 위해 남김.

## 미확정 (제안 상태 — 구현 전 Lois 확인 필요)
문서·코드에 넣을 땐 `// 제안(미확정)` 주석이나 문서의 **[제안]** 표시를 붙인다.
- 되돌리기(5초)와 푸시: 푸시를 5초 늦게 보내서 되돌리면 안 나가게
- 이메일 코드 로그인을 되살릴지 + 그때 쓸 커스텀 SMTP (2026-12-21 구글만으로 결정, 구글 계정 없는 친구가 생기면 재검토)
- Supabase 일시정지 방지 핑을 GitHub Actions 대신 **Cloudflare 크론**으로
- 분실·탈퇴 규칙 (2단계로 미룸)
- iOS 홈 화면 추가 안내 그림 세트

## 스택
| 영역 | 선택 |
|---|---|
| 프론트 | React + Vite + TypeScript(strict) + Tailwind, `vite-plugin-pwa`(injectManifest) |
| 데이터 패칭 | TanStack Query + Supabase Realtime으로 캐시 무효화 |
| 다국어 | 문구 사전 `src/i18n/{ko,en}.ts` (라이브러리는 계획 단계에서 결정, 가벼운 것) |
| 백엔드 | Supabase: Auth(Google만, 이메일 코드는 숨김), Postgres(RLS + RPC), Realtime, Edge Functions(Deno) |
| 호스팅 | Cloudflare Pages |
| 푸시 | Web Push(VAPID), Edge Function `send-push` |
| IaC | Terraform (Cloudflare, Supabase provider) — 2단계 |
| CI/CD | GitHub Actions |
| 테스트 | vitest(+ Testing Library), pgTAP(`supabase test db`), 필요 시 Playwright |

## 폴더 구조
```
ladies-reading-club/
├── CLAUDE.md
├── apps/web/
│   ├── public/                # manifest, 아이콘(180/192/512), 온보딩 그림 SVG
│   └── src/
│       ├── domain/            # 상태 전이, 버튼 매트릭스, 다음 받을 사람 — 순수 함수 + *.test.ts
│       ├── onboarding/        # 환경 감지(env.ts), 화면 A/A'/B/C
│       ├── pages/             # Home, Shelf, BookDetail, Status, Me, Admin, RegisterBook
│       ├── components/
│       ├── i18n/              # ko.ts, en.ts (모든 화면·푸시 문구)
│       ├── lib/               # supabase client, push 구독, 날짜(Asia/Seoul)
│       ├── styles/tokens.css  # 시안 v1.1의 CSS 변수 그대로
│       └── sw.ts              # Service Worker (push, notificationclick)
├── supabase/
│   ├── migrations/            # 스키마 → RLS → RPC → 뷰 순서
│   ├── functions/             # send-push, book-search, enrich-book
│   ├── tests/                 # pgTAP
│   └── seed.sql               # 가상 닉네임만
├── infra/                     # Terraform (2단계)
├── .github/workflows/
└── docs/
    ├── db-schema.md
    ├── phase0-checklist.md
    ├── plans/                 # superpowers 계획 문서
    └── adr/
```

## 코딩 규칙
- **상태 변경은 전부 Postgres RPC(`security definer`)로만.** 클라이언트가 `books/requests/reads/events`를 직접 INSERT/UPDATE/DELETE 하지 않음.
- 상태 전이·버튼 노출 로직은 `apps/web/src/domain/`에 **순수 함수**로. DB RPC와 같은 규칙이어야 하고, 같은 시나리오 표로 양쪽을 테스트.
- 모든 RPC는: 책 행 `select ... for update` 잠금 → 권한 확인 → 상태 검증 → 변경 → `events` 기록, 한 트랜잭션.
- 시각은 `timestamptz`(UTC) 저장, **집계·표시는 Asia/Seoul**.
- `events`는 지우지 않음(append only).
- TypeScript `any` 금지. Supabase 타입은 `supabase gen types`로 생성해서 사용.
- 컴포넌트에 문자열 하드코딩 금지 → 전부 `i18n` 사전 키로. 키를 추가하면 ko/en 둘 다 채움.
- 색·글꼴·간격은 `tokens.css` 변수만 사용 (Tailwind 테마에 연결). 임의 hex 금지.
- 모바일 우선 375px, 터치 영역 최소 44px.
- 커밋은 작게, 메시지는 한국어 또는 영어 한 줄 요약 + 이유.

## 원칙 (제품)
1. **개발 용어 금지.** 화면·푸시 어디에도 "웹앱, PWA, 브라우저, 캐시, 권한, 서버, 에러 코드" 같은 말을 쓰지 않음. "앱, 아이콘, 알림"만.
2. 할 일이 먼저. 앱을 열면 지금 내가 할 일이 맨 위.
3. 버튼은 할 수 있는 것만. 못 하면 숨기거나 회색 + 이유.
4. 타이핑은 책 검색할 때만.
5. 실시간: 친구가 누르면 내 화면도 바로 바뀜.
6. 실수는 되돌릴 수 있게.

## 보안·개인정보
- 시크릿(정보나루 키, 국중도 키, VAPID 개인키, service_role 키)은 **코드·클라이언트 번들·저장소에 절대 넣지 않음.** Edge Function 환경변수 / GitHub Secrets만.
- `.env*`는 `.gitignore`. 예시는 `.env.example`에 키 이름만.
- 수집하는 개인정보는 이메일, 표시 이름, **배송 주소(선택)** 뿐. 배송 주소는 따로 표에 두고, **나에게 책을 보내야 하는 사람(그 책의 보유자, 내가 pass_to일 동안)만** 볼 수 있다. 본인은 자기 주소를 보고 고칠 수 있다. (2026-12-18 Lois 확정)
- **시드·테스트·예시에는 가상 닉네임만** (보리, 모모, 두부, 콩이, 밤톨). 실제 친구 이름 금지.

## 테스트 방법
```bash
# 프론트 단위 테스트 (도메인 로직 포함)
cd apps/web && npm test            # vitest
npm run typecheck && npm run lint

# DB (로컬 Supabase, Docker 필요)
supabase start
supabase db reset                  # migrations + seed 적용
supabase test db                   # pgTAP: 전이·권한 테스트
```
- 도메인: 상태 전이표(`docs/db-schema.md` 4장)의 **모든 행**에 테스트가 하나씩 있어야 함.
- 권한: "pending 멤버는 책을 못 본다", "보유자 아닌 사람은 finish_reading 불가" 같은 거부 케이스도 pgTAP으로.
- 완료라고 말하기 전에 위 명령을 실제로 돌려 통과를 확인 (verification-before-completion).
- 아이폰 동작(푸시, 홈 화면, 로그인 복귀)은 자동 테스트가 안 되므로 `docs/phase0-checklist.md`에 실기기 결과를 기록.

## 개발 단계
- **0단계:** 기술 검증 (`docs/phase0-checklist.md`). 끝나기 전엔 기능 개발 안 함.
- **1단계 MVP:** 온보딩, 로그인+승인, 스키마/RLS/RPC, 홈·책장·책 상세·책 등록(정보나루 검색), 버튼 매트릭스, 현황 매트릭스, Realtime, 푸시+배지, HOLDING/반납 흐름, 보냈어요/IN_TRANSIT(2026-12-22 앞당김), 메타데이터 수집, 결산용 날짜 기록, CI·자동 배포, 한/영.
- **2단계:** 모두 받았어요, 되돌리기·강제 전달·순서 변경, 통계, 리마인드, Terraform, PR 프리뷰, 보안 스캔, ADR.
- **3단계:** 위시리스트, 월별·연말 결산 화면, 장르·키워드 시각화, 완주 축하.
