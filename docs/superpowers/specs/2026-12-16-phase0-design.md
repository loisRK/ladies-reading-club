# 0단계 검증 앱 설계 (진짜 앱의 뼈대)

- 날짜: 2026-12-16
- 상태: 초안 (Lois 승인 대기)
- 관련: `CLAUDE.md`, `docs/phase0-checklist.md`, `docs/db-schema.md`, `교환독서앱_기획안.md` 4장

## 1. 왜 만드나
`docs/phase0-checklist.md`의 A~F 항목을 **실제 아이폰**으로 확인하려면 배포된 최소 앱이 필요하다.
검증이 끝나야 1단계 기능 개발을 시작할 수 있다 (CLAUDE.md 개발 단계).
버리는 시험판 대신 **1단계가 그대로 이어서 쓸 뼈대**로 만든다. 폴더 구조, 빌드, 배포, CI, Service Worker, 환경 감지, 로그인, 푸시 구독을 0단계에서 한 번 제대로 세워 두면 1단계는 그 위에 화면만 올리면 된다.

## 2. 목표 / 비목표 / 실패 조건
**목표**
- 체크리스트 A1~E8, F1~F2를 이 앱 하나로 모두 실행하고 결과를 기록할 수 있다.
- 점검 결과를 화면에서 한 번에 복사해 체크리스트에 붙여 넣을 수 있다.
- 환경 감지(`env.ts`)와 온보딩 화면 분기 함수는 1단계에서 수정 없이 재사용한다 (TDD).
- `main` push → CI(타입·린트·테스트) → Cloudflare Pages 자동 배포.

**비목표 (1단계로 미룸)**
- 실제 온보딩 화면 A/A'/B/C 디자인과 그림, 책 관련 테이블과 RPC, 승인 흐름, Realtime, `enrich-book`, Terraform.

**실패 조건 (기술적으로 돌아가도 실패)**
- 시크릿(정보나루·국중도 키, VAPID 개인키, service_role)이 번들·저장소·개발자도구에 보인다.
- 0단계용으로 만든 구조를 1단계에서 갈아엎어야 한다 (폴더, 마이그레이션 순서, 감지 함수).
- 친구 폰으로 테스트할 때 친구가 개발 용어 때문에 헷갈린다. 점검 페이지는 Lois용이지만, 친구가 직접 누르는 버튼 문구는 쉬운 말로 쓴다.

## 3. 접근 방식 (검토한 것)
| 안 | 내용 | 장단점 |
|---|---|---|
| **1. 진짜 앱의 뼈대 (선택)** | CLAUDE.md 폴더 구조대로 `apps/web` + `supabase/`를 세우고, 0단계 기능은 숨겨진 점검 페이지 `/check` 하나에 모음 | 처음엔 조금 느림. 대신 1단계가 이어서 씀. 포트폴리오 측면에서 CI/CD와 마이그레이션 이력이 처음부터 남음 |
| 2. 버리는 시험판 | 정적 HTML 하나 + 함수 몇 개 | 빠름. 대신 1단계에서 처음부터 다시 만들어야 하고, 검증한 환경과 실제 앱 환경이 달라질 위험 |

**Lois가 1번을 선택함 (2026-12-16).**

## 4. 결정된 것 (CLAUDE.md 기준, Lois 확정)
- 스택: React + Vite + TS(strict) + Tailwind, `vite-plugin-pwa`(injectManifest), Supabase(Auth·Postgres·Edge Functions), Cloudflare Pages, GitHub Actions, vitest, pgTAP.
- 로그인: Google + 이메일 **6자리 코드**. 링크 방식은 쓰지 않음.
- 책 API: 정보나루(메인) + 국중도 ISBN 서지(보조). 키는 Edge Function 환경변수에만 둔다.
- 언어: 폰 언어(`navigator.language`)를 따라가고, 기본은 한국어.
- 시드·예시에는 가상 닉네임만 쓴다.

## 5. 설계

### 5.1 화면 (라우트)
- `/` : 빈 홈. 앱 이름과 "준비 중" 한 줄만 둔다 (i18n). 홈 화면에 추가하는 대상 페이지.
- `/check` : 점검 페이지. 어디에도 링크하지 않는다. 위에서 아래로 체크리스트 순서를 따른다.

```
┌ 점검 ─────────────────────────────┐
│ [환경] 앱 안 브라우저: Instagram     │  ← A3, D1, D5, D6
│       iOS 17.2 · Safari · 홈 화면 앱 │
│       → 보낼 화면: A                 │
│       알림 지원: 예 / 권한: default   │
├ 알림 ─────────────────────────────┤
│ [알림 켜기] [테스트 알림] [10초 뒤]  │  ← B1~B5, B7
│ [배지 3] [배지 지우기]               │  ← B6
├ 로그인 ───────────────────────────┤
│ 상태: 로그인됨 (b***@example.com)      │
│ [Google로 계속하기] [이메일 코드]     │  ← C1~C5
├ Safari로 ─────────────────────────┤
│ [Safari로 열기] [주소 복사하기]       │  ← D2, D4
├ 책 검색 ──────────────────────────┤
│ [검색어____] [검색] → 결과 + 원본 JSON │  ← E2~E5, E7, E8
│ 결과 줄 탭 → 상세·키워드·국중도 조회    │
├──────────────────────────────────┤
│ [점검 결과 복사]  ← 위 결과를 텍스트로 │
└──────────────────────────────────┘
```
- **[내 결정]** 실제 화면 순서는 **환경 → 로그인 → 알림 → Safari로 → 책 검색**이다 (위 그림보다 로그인이 먼저). `push_subscriptions.member_id`가 not null이고, 1단계 화면 C의 순서(로그인 → 이름 → 알림)와도 맞추기 위해서다. 로그인 전에는 [알림 켜기]를 회색으로 두고 "먼저 로그인해 주세요"를 보여 준다. 체크리스트도 C1 → B1 순서로 진행한다. [배지 3]은 로그인 없이 쓸 수 있다.
- 친구가 직접 누를 버튼(알림 켜기, 로그인, 주소 복사)에는 쉬운 말을 쓴다. 감지 결과 표시줄에는 기술 값(UA 요약, `display-mode`)을 보여 줘도 된다. **[내 결정]** 점검 페이지는 Lois용 도구라서 이렇게 예외를 둔다. 1단계 화면에는 원칙 1(개발 용어 금지)을 그대로 적용한다.
- 문구는 전부 `src/i18n/{ko,en}.ts`의 `check.*` 키로 넣고, ko/en 둘 다 채운다.
- 스타일은 시안 v1.1의 CSS 변수를 `src/styles/tokens.css`로 옮겨 Tailwind 테마에 연결한다. 점검 페이지 꾸밈은 최소로 한다.

### 5.2 환경 감지 (`src/onboarding/env.ts`) — TDD 대상
- `detectEnv(input: { userAgent, standalone: boolean, maxTouchPoints, hasPushManager, hasNotification })` → 순수 함수
  - 반환: `{ platform: 'ios'|'android'|'desktop', iosVersion: {major, minor}|null, inApp: 'instagram'|'kakaotalk'|'facebook'|'line'|null, browser: 'safari'|'chrome'|'firefox'|'edge'|'other', standalone, pushCapable }`
  - 감지 규칙은 기획안 4.1 그대로. iPadOS는 `Macintosh` + `maxTouchPoints > 1`로 판별.
- `onboardingScreen(env)` → `{ screen: 'A'|'A_PRIME'|'B'|'C'|'OTHER', oldIos: boolean }` (기획안 4.1의 ①~⑦)
  - **[내 결정]** 조건이 겹치면 위에서부터 먼저 맞는 것을 고른다: ① standalone → `C` (iOS 16.4+에서는 크롬 등으로 추가한 아이콘도 포함) ② 앱 안 브라우저(OS 상관없음) → `A` ③ iOS의 Safari 외 브라우저 → `A_PRIME` ④ iOS Safari → `B` ⑤ 나머지(안드로이드·PC) → `OTHER`
  - 16.4 미만(⑥)은 화면이 아니라 `oldIos` 표시로 따로 둔다. 기획안의 "앱은 쓸 수 있게"에 맞춰, 어느 화면에서든 알림 불가 안내를 덧붙이는 용도다.
- 브라우저에서 입력을 모으는 얇은 래퍼(`readEnvInput()`)는 테스트 대상에서 뺀다.
- 테스트: 실제 UA 문자열 표본(인스타·카톡·페북·크롬 iOS·Safari 16.3/16.4/17·iPadOS·안드로이드·맥)으로 표 기반 테스트. 0단계 실기기에서 모은 UA는 표본에 추가한다.
- 0단계에서 D1의 "화면 A 뜸"은 **보낼 화면 이름 표시**로 확인한다. 실제 화면 A는 1단계에서 만든다.

### 5.3 PWA
- `manifest.webmanifest`: `name`, `short_name: "교환독서"`, `display: standalone`, `start_url: "/"`, `theme_color`/`background_color`는 tokens에서 가져온다. 영어 이름은 1단계에서 정한다.
- 아이콘 180/192/512: **[내 결정]** 임시 아이콘(단색 배경 + "교" 글자)을 쓰고, 1단계에서 교체한다.
- `index.html`: `apple-touch-icon`, `apple-mobile-web-app-title`, `apple-mobile-web-app-capable`, status bar 색.
- `src/sw.ts` (injectManifest)
  - 앱 껍데기를 precache해서 A5 오프라인 상태에서도 마지막 화면이 뜨게 한다. 오프라인 안내 한 줄.
  - `push`: payload `{ title, body, url, badge? }` → `showNotification`, `badge` 값이 있으면 `setAppBadge`.
  - `notificationclick`: `url`(기본 `/check?from=push`)로 열린 창에 focus하거나 새로 연다 → B5.
- 배지 버튼(B6)은 페이지에서 `navigator.setAppBadge(3)` / `clearAppBadge()`를 호출한다.

### 5.4 로그인 (Supabase Auth)
- Google: `signInWithOAuth`를 **리다이렉트 방식**으로 쓴다 (팝업 아님). `redirectTo`는 `/check`. C1(홈 화면 앱으로 돌아오는지)이 바로 이걸 시험한다.
- 이메일: `signInWithOtp({ email, options: { shouldCreateUser: true } })` → `verifyOtp({ type: 'email', token })`. 메일 템플릿에 `{{ .Token }}`을 쓰도록 설정한다 (대시보드 설정이며, 설정 문서로 남긴다).
- 세션은 supabase-js 기본값(localStorage, 자동 갱신)으로 둔다 → C2.
- SMTP는 0단계에서 기본 메일을 쓴다. C4 결과를 보고 별도 SMTP **[제안]**을 판단한다.

### 5.5 DB (0단계 마이그레이션)
`docs/db-schema.md`의 정의를 **그대로** 쓰고, 이번에는 아래만 만든다. 1단계 마이그레이션은 이 뒤에 이어 붙인다.
1. `0001_members.sql`: enum `member_role`, `member_status`, 테이블 `members`
   - `auth.users` INSERT 트리거 `handle_new_user()` → `members` 행 생성 (`status='pending'`, `display_name` = Google 이름 또는 이메일 앞부분을 20자로 자름, `locale` = 가입 시 전달한 값 또는 `'ko'`)
2. `0002_push_subscriptions.sql`: 테이블 `push_subscriptions`
3. `0003_rls_phase0.sql`: 헬퍼 `is_active_member()`, `is_admin()`, 그리고 db-schema 7장 중 `members`와 `push_subscriptions` 행에 해당하는 정책
   - `members`는 본인 `display_name`, `locale`, `installed_at`, `push_tested_at`만 UPDATE (컬럼 권한)
   - `push_subscriptions`는 본인 행만 SELECT/INSERT/DELETE. `endpoint` 충돌 시 처리는 **[내 결정]** 같은 endpoint면 기존 행을 지우고 다시 넣는 RPC `save_push_subscription(endpoint, p256dh, auth, user_agent)` (security definer)로 한다. 한 기기를 다른 계정으로 다시 구독하는 경우를 처리하기 위해서다.
- 점검 페이지는 진입 시 `installed_at`(standalone일 때, null이면)과 `locale`을 갱신한다. 테스트 알림 수신은 자동으로 확인할 수 없으므로 **[받았어요]** 버튼으로 `push_tested_at`을 기록한다.
- pgTAP: 남의 `push_subscriptions` 안 보임 / 남의 `members` 수정 불가 / 본인 `role`·`status` 수정 불가 / pending은 자기 `members` 행만 보임 / 트리거가 pending 행을 만듦.
- `seed.sql`: 가상 닉네임(보리, 모모, 두부, 콩이, 밤톨) 멤버만 넣는다.

### 5.6 Edge Functions (Deno)
공통: Supabase JWT 검증을 켠다 (로그인한 사람만 호출 가능). 키는 함수 환경변수에만 두고, `.env.example`에는 이름만 적는다.

**`send-push`**
- 입력 `{ delaySeconds?: 0|10, kind: 'test' }` → 호출한 **본인의** 구독 전체로 발송.
- `delaySeconds=10`: 함수 안에서 기다렸다가 보낸다. 그 사이 폰을 잠그면 B4(앱 꺼짐·잠금 화면)를 **기기 하나로** 시험할 수 있다. **[내 결정]** "다른 기기에서 발송"하는 시나리오를 대신하는 방법이다.
- 문구: `members.locale` 기준으로 고른다 → B7. 푸시 문구 사전은 `supabase/functions/_shared/push-i18n.ts`에 웹 i18n과 같은 키로 둔다. 웹 사전과 하나로 합치는 방법은 1단계 계획에서 정한다.
- VAPID 개인키는 환경변수에 둔다. 공개키는 빌드 환경변수 `VITE_VAPID_PUBLIC_KEY`로 넘긴다 (공개해도 되는 값).
- 응답이 404/410이면 해당 구독 행을 삭제하고, 성공하면 `last_ok_at`을 갱신한다. 결과(성공 n / 실패 n)를 돌려준다.
- 순수 로직(payload 만들기, 응답 코드별 처리)은 `deno test`로 테스트한다.

**`book-search`**
- 입력 `{ mode: 'search', query }` | `{ mode: 'detail', isbn }` | `{ mode: 'keywords', isbn }` | `{ mode: 'nl', isbn }`
- 각각 정보나루 도서검색 / 도서 상세 / 키워드 목록 / 국중도 ISBN 서지를 호출한다.
- 반환: `{ normalized, raw }`. `normalized`는 `{ title, author, publisher, isbn13, coverUrl, pubDate, kdc?, pageCount?, keywords? }`, `raw`는 원본 응답이다. 점검 페이지가 원본을 보여 줘서 필드명을 기록한다 → db-schema 9장 갱신에 씀.
- 정규화 함수는 실제 응답 표본(0단계에서 받은 것)으로 `deno test`. 표본을 받기 전에는 공식 문서의 예시로 시작한다.
- `enrich-book`과 Database Webhook은 1단계에서 만든다.

### 5.7 저장소·CI/CD·배포
- 로컬 `git init`, 기능 브랜치에서 작업한다. GitHub 원격 저장소 생성과 첫 push는 **Lois 확인 후**에 한다.
- GitHub Actions
  - `ci.yml` (PR + main): `npm ci` → `typecheck` → `lint` → `vitest` → `deno test` (functions)
  - `deploy-web.yml` (main): 빌드 → `wrangler pages deploy` (Cloudflare API 토큰은 GitHub Secrets에 둔다)
  - DB 마이그레이션과 함수 배포는 0단계에서 **수동**(`supabase db push`, `supabase functions deploy`)으로 한다. 자동화는 1단계 범위다.
- **[내 결정]** Cloudflare Pages의 Git 연동 대신 Actions에서 배포한다. 포트폴리오에 파이프라인이 코드로 남기 때문이다.
- F2: Supabase 리전(서울 우선)은 체크리스트에 기록한다.
- F3 일시정지 방지 핑은 **[제안](미확정)** 상태라 이번 범위에서 뺀다. Lois가 확정하면 추가한다.

### 5.8 Lois 확정 (2026-12-16, 리뷰 후)
- **주소:** Cloudflare 기본 `*.pages.dev` 주소를 0단계에서 정하고 1단계 이후에도 그대로 쓴다. 홈 화면 아이콘, 세션, 푸시 구독이 오리진(origin)에 묶여 있기 때문이다. Pages 프로젝트 이름은 setup 첫 단계에서 Lois와 정하며, Google OAuth 리다이렉트와 Supabase 허용 URL은 이 주소 하나로 등록한다.
- **Supabase:** 0단계 프로젝트를 1단계 운영에 그대로 쓴다. 친구들이 테스트하며 만든 pending 계정과 구독은 실제 데이터가 된다. 따라서 1단계 승인 흐름은 기존 pending 행을 승인하는 방식이어야 하고, 0단계 마이그레이션은 되돌리지 않고 앞으로만 쌓는다. 첫 관리자 지정은 0단계에서 SQL로 수동 처리하고, 그 방법은 `docs/setup.md`에 적는다.
- **저장소:** GitHub 공개 저장소로 한다. 첫 커밋 전에 다음을 처리한다.
  - 기획안·시안 HTML·HANDOFF의 실제 이름을 가상 닉네임 또는 "관리자"로 바꾼다.
  - `.gitignore`(`.env*`, `supabase/.temp` 등)를 둔다.
  - CI에 시크릿 스캔(gitleaks 등)을 넣는다.
  - 커밋 전에 실제 이름이 남았는지 grep으로 확인한다.

### 5.9 필요한 계정·키 (Lois가 준비)
GitHub, Supabase 프로젝트, Cloudflare(Pages + API 토큰), Google Cloud OAuth 클라이언트(리다이렉트 URI = Supabase 콜백), 정보나루 인증키, 국중도 인증키, VAPID 키쌍(`npx web-push generate-vapid-keys`로 로컬 생성).
설정 순서는 `docs/setup.md`에 체크리스트로 적는다.

## 6. 빌더에게 맡기는 것
- 패키지 관리자와 버전, 린트 설정(ESLint flat config), Tailwind 버전별 설정 방식
- i18n 구현 방식 (가벼운 자체 사전 + 타입 안전한 키 함수 권장)
- 웹 푸시 발송 라이브러리 선택 (Deno에서 VAPID 서명이 되는 것)
- 점검 페이지 컴포넌트 분리 방식, "점검 결과 복사" 텍스트 형식
- UA 표본 수집 범위 (기획안 4.1의 모든 분기를 덮을 것)

## 7. 완료 기준
- `npm test`, `npm run typecheck`, `npm run lint`, `deno test`, `supabase test db`가 통과한다.
- 배포 주소에서 Lois 폰으로 A1~A3, B1~B3을 한 번 통과한다 (나머지는 Lois와 친구들이 체크리스트로 진행).
- 저장소·번들 어디에도 시크릿이 없다 (E8, 빌드 결과물 grep으로 확인).
