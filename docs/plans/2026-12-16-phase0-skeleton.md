# 0단계 검증 앱 (진짜 앱의 뼈대) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `docs/phase0-checklist.md` A~F를 실제 아이폰으로 돌릴 수 있는 최소 앱(빈 홈 + 숨겨진 점검 페이지 `/check`)을 1단계가 그대로 이어 쓸 구조로 세우고 Cloudflare Pages에 배포한다.

**Architecture:** npm workspaces 모노레포. `apps/web`(React+Vite PWA, injectManifest SW)과 `supabase/`(마이그레이션·pgTAP·Edge Functions)로 나눈다. Edge Function의 순수 로직은 `supabase/functions/_shared/`에 두고 `deno test`로 테스트한다. DB는 Supabase CLI(전역 설치) + pgTAP로 테스트한다. 배포는 GitHub Actions → `wrangler pages deploy`.

**Tech Stack:** React, Vite, TypeScript(strict), Tailwind, vite-plugin-pwa(injectManifest), supabase-js, Supabase CLI 3.6(Homebrew 전역), Deno 2.9(Homebrew 전역), Postgres + pgTAP, Deno Edge Functions, vitest + Testing Library, ESLint(flat config), GitHub Actions, wrangler, gitleaks.

**Spec:** `docs/superpowers/specs/2026-12-16-phase0-design.md` (함께 읽을 것: `CLAUDE.md`, `docs/db-schema.md` 3·7장, `docs/phase0-checklist.md`, `교환독서앱_기획안.md` 4장)

## Global Constraints
- 라이브러리 API(vite-plugin-pwa, supabase-js, Supabase CLI, Tailwind, wrangler, 웹 푸시 라이브러리)는 쓰기 전에 Context7로 현재 문서를 확인한다.
- TypeScript strict, `any` 금지. Supabase 타입은 `supabase gen types typescript --local > apps/web/src/lib/database.types.ts`로 생성한다.
- 컴포넌트 문자열 하드코딩 금지. 전부 `src/i18n/{ko,en}.ts` 키로 넣고, 키를 추가하면 ko/en 둘 다 채운다.
- 색·글꼴·간격은 `src/styles/tokens.css` 변수만 쓴다 (시안 v1.1 13~21행을 그대로 옮김). 임의 hex 금지.
- 모바일 375px 기준, 터치 영역 최소 44px.
- 시크릿은 코드·번들·저장소에 넣지 않는다. 웹 빌드 환경변수는 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY` 세 개뿐이다. 함수 시크릿 이름은 `DATA4LIBRARY_KEY`, `NL_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`이다.
- 시드·테스트·예시에는 가상 닉네임(보리, 모모, 두부, 콩이, 밤톨)만 쓴다.
- 작업 브랜치는 `feat/phase0-skeleton`이다. **원격 push, GitHub 설정, Supabase·Cloudflare 원격 작업은 매번 Lois에게 확인한 뒤에 한다.**
- 로컬 도구: Deno 2.9.9, Supabase CLI 3.6.0 (2026-12-16 Lois 요청으로 Homebrew 전역 설치함), Docker. wrangler는 devDependency + `npx`로 쓴다. 이 밖의 전역 설치는 하지 않는다.
- 커밋은 작게, 한 줄 요약 + 이유로 쓰고 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`를 붙인다.
- 함수 테스트는 spec대로 `deno test`로 한다. 단언은 `jsr:@std/assert`를 쓴다. 함수 의존성은 `supabase/functions/deno.json`의 imports로 관리한다. `deno check`와 `deno lint`도 함수 코드에 돌린다.

## Review Focus
1. 알림 권한이 이미 `denied`인 상태에서 [알림 켜기]를 누르면 팝업이 다시 뜨지 않는다. 깨지지 않고 "설정 → 알림 → 교환독서에서 켜 주세요" 안내가 떠야 한다 → Task 9 테스트.
2. 이메일 코드가 틀렸거나 만료됐을 때 쉬운 말 안내가 뜨고 다시 입력할 수 있어야 한다 → Task 9 테스트.
3. 정보나루가 실패(한도 초과·장애)했을 때와 결과가 0건일 때를 구분해서 보여 줘야 한다 ("찾는 책이 없어요" vs "지금은 검색이 안 돼요") → Task 8 정규화 테스트 + Task 9 테스트.
4. 구독이 하나도 없는 사람이 [테스트 알림]을 누르면 `{ sent: 0 }`이 돌아오고 "먼저 알림을 켜 주세요"가 떠야 한다 → Task 7 + Task 9 테스트.
5. `setAppBadge`가 없는 환경(Safari 탭, 데스크톱 일부)에서는 배지 버튼이 회색 + 이유로 표시되고, 눌러도 예외가 나지 않아야 한다 → Task 9 테스트.

---

### Task 1: 공개 저장소 준비 (실제 이름 정리, .gitignore, 첫 커밋)

**Files:**
- Modify: `교환독서앱_기획안.md` (실제 이름 11곳 + 예시 이름)
- Modify: `docs/superpowers/specs/2026-12-16-phase0-design.md:58` (마스킹 이메일 도메인을 example.com으로)
- Create: `.gitignore`, `.env.example`, `README.md`(한 문단: 무엇인지 + 문서 위치)

**Interfaces:**
- Produces: `main`에 첫 커밋, 작업 브랜치 `feat/phase0-skeleton`

- [ ] **Step 1: 기획안의 이름을 가상 닉네임으로 바꾼다.** 매핑은 실제 이름 5개를 보리, 모모, 두부, 콩이, 밤톨이로 바꾼다 (완료). 5행 문구는 `> 예시 이름은 전부 가상 닉네임이다 (보리 = 관리자).`로 바꾼다.
- [ ] **Step 2: 검사.** `grep -rn "<실제 이름 5개>" --include=*.md --include=*.html .` 결과가 0줄이어야 한다. 흔한 낱말이 일반 단어로 쓰인 곳이 나오면 그 줄은 사람 이름이 아닐 때만 그대로 둔다.
- [ ] **Step 3: `.gitignore`를 만든다.** `node_modules/`, `dist/`, `.env*`(단 `!.env.example`), `supabase/.temp/`, `supabase/.branches/`, `.DS_Store`, `*.local`, `.wrangler/`를 넣는다.
- [ ] **Step 4: `.env.example`을 만든다.** Global Constraints의 웹 변수 3개와 함수 시크릿 5개를 **이름만** 적고, 섹션 주석으로 웹/함수를 구분한다.
- [ ] **Step 5: 첫 커밋 (main, push 안 함)**
```bash
git add -A && git status   # .env 파일이 없는지 눈으로 확인
git commit -m "docs: 기획·설계 문서 첫 커밋 (공개 저장소용으로 실제 이름 정리)"
git switch -c feat/phase0-skeleton
```

---

### Task 2: 모노레포와 웹 앱 뼈대 (Vite·TS·Tailwind·ESLint·vitest·tokens)

**Files:**
- Create: `package.json`(루트: `workspaces: ["apps/web"]`, devDeps 없음; scripts `test`(=web vitest), `test:functions`(=`deno test --allow-env supabase/functions`), `check:functions`(=`deno check` + `deno lint` on `supabase/functions`), `typecheck`, `lint`, `db:start`(=`supabase start`), `db:reset`(=`supabase db reset`), `db:test`(=`supabase test db`))
- Create: `supabase/functions/deno.json` (imports: `@std/assert` → `jsr:@std/assert@1`, 이후 Task 7·8에서 supabase-js·웹 푸시 라이브러리 추가)
- Create: `apps/web/` Vite React-TS 앱 (`package.json` scripts `dev`, `build`, `preview`, `test`, `typecheck`(`tsc -b --noEmit`), `lint`)
- Create: `apps/web/src/styles/tokens.css`, `apps/web/src/main.tsx`, `apps/web/src/App.tsx`(라우팅), `apps/web/src/pages/Home.tsx`
- Test: `apps/web/src/App.test.tsx`

**Interfaces:**
- Produces: 라우트 `/` → `Home`, `/check` → `Check`(Task 9에서 채움, 지금은 빈 컴포넌트). 라우터는 **[내 결정]** 라이브러리 없이 `location.pathname` 분기로 한다 (화면 2개뿐). 1단계에서 라우터를 정한다.

- [ ] **Step 1: 실패하는 테스트.** `App.test.tsx`에서 `/` 렌더 시 `heading`에 i18n `app.name` 값("교환독서")이 있고, `/check` 렌더 시 `data-testid="check-page"`가 있는지 확인한다. (i18n은 Task 3에서 만든다. 이 단계에서는 문자열 상수로 두고 Task 3에서 교체한다.)
- [ ] **Step 2:** `npm test -w apps/web` → FAIL
- [ ] **Step 3: 구현.** Vite 템플릿에서 시작해 `tsconfig` strict + `noUncheckedIndexedAccess`를 켠다. ESLint에 `@typescript-eslint/no-explicit-any: error`를 둔다. Tailwind 테마 색·반경·글꼴은 tokens.css 변수(`var(--primary)` 등)에 연결한다. `body` 배경은 `var(--canvas)`, 글자는 `var(--ink)`로 한다.
- [ ] **Step 4:** `npm test -w apps/web && npm run typecheck && npm run lint` → 모두 통과
- [ ] **Step 5: 커밋** `chore: 웹 앱 뼈대 (Vite+TS strict+Tailwind, 시안 v1.1 토큰 연결)`

---

### Task 3: 다국어 사전 (ko/en, 폰 언어 따라가기)

**Files:**
- Create: `apps/web/src/i18n/ko.ts`, `en.ts`, `index.ts`
- Test: `apps/web/src/i18n/i18n.test.ts`
- Modify: `Home.tsx`, `App.test.tsx` (상수 → `t('app.name')`)

**Interfaces:**
- Produces:
  - `type Locale = 'ko' | 'en'`
  - `pickLocale(language: string | undefined): Locale`
  - `type MessageKey = keyof typeof ko` (`ko`는 `as const` 객체, `en: Record<MessageKey, string>`라서 키가 빠지면 타입 에러)
  - `t(key: MessageKey, vars?: Record<string, string | number>, locale?: Locale): string` (`{name}` 치환)
  - `currentLocale(): Locale` (= `pickLocale(navigator.language)`)

- [ ] **Step 1: 실패하는 테스트**
```ts
expect(pickLocale('ko-KR')).toBe('ko');
expect(pickLocale('en-US')).toBe('en');
expect(pickLocale('en')).toBe('en');
expect(pickLocale('ja-JP')).toBe('ko');   // 기본은 한국어
expect(pickLocale(undefined)).toBe('ko');
expect(t('app.name', undefined, 'en')).toBe('Book Relay'); // [내 결정] 임시 영어 이름
expect(t('check.push.sentCount', { n: 2 }, 'ko')).toBe('2개 기기로 보냈어요');
expect(Object.keys(en).sort()).toEqual(Object.keys(ko).sort());
```
- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3: 구현.** 라이브러리 없이 자체 사전으로 만든다. `pickLocale`은 소문자 접두사가 `en`이면 `en`, 나머지는 `ko`로 한다.
- [ ] **Step 4:** 실행 → PASS, typecheck 통과
- [ ] **Step 5: 커밋** `feat(i18n): ko/en 사전과 폰 언어 선택`

---

### Task 4: 환경 감지와 온보딩 화면 분기 (`env.ts`)

**Files:**
- Create: `apps/web/src/onboarding/env.ts`, `apps/web/src/onboarding/ua-fixtures.ts`
- Test: `apps/web/src/onboarding/env.test.ts`

**Interfaces:**
- Produces:
```ts
type EnvInput = { userAgent: string; standalone: boolean; maxTouchPoints: number; hasPushManager: boolean; hasNotification: boolean };
type Env = { platform: 'ios'|'android'|'desktop'; iosVersion: { major: number; minor: number } | null;
  inApp: 'instagram'|'kakaotalk'|'facebook'|'line'|null; browser: 'safari'|'chrome'|'firefox'|'edge'|'other';
  standalone: boolean; pushCapable: boolean };
type Screen = 'A'|'A_PRIME'|'B'|'C'|'OTHER';
detectEnv(input: EnvInput): Env
onboardingScreen(env: Env): { screen: Screen; oldIos: boolean }
readEnvInput(): EnvInput   // 브라우저 값 수집. 테스트 제외
```

- [ ] **Step 1: UA 표본.** `ua-fixtures.ts`에 이름 붙인 실제 UA 문자열을 모은다. iOS 17 Safari, iOS 16.3 Safari, iOS 16.4 Safari, iOS 인스타 인앱, iOS 카톡 인앱(`KAKAOTALK`), iOS 페북(`FBAN`), iOS 라인(`Line/`), iOS 크롬(`CriOS`), iOS 파이어폭스(`FxiOS`), iOS 엣지(`EdgiOS`), iPadOS(Macintosh UA), 안드로이드 크롬, 안드로이드 인스타, 맥 Safari, 윈도 크롬.
- [ ] **Step 2: 실패하는 표 기반 테스트** (`it.each`). 반드시 포함할 행:
  - 인스타 iOS 17, standalone=false → `inApp:'instagram'`, `{screen:'A', oldIos:false}`
  - 카톡 iOS → `inApp:'kakaotalk'`, `A`
  - 안드로이드 인스타 → `A` (앱 안 브라우저는 OS 상관없음)
  - iOS 크롬, standalone=false → `browser:'chrome'`, `A_PRIME`
  - iOS 크롬, standalone=true → `C` (홈 화면 앱이 우선)
  - iOS 17 Safari, standalone=false → `B`. standalone=true → `C`
  - iOS 16.3 Safari → `iosVersion {16,3}`, `{screen:'B', oldIos:true}`
  - iOS 16.4 Safari → `oldIos:false`
  - iPadOS(Macintosh, maxTouchPoints=5) → `platform:'ios'`. 같은 UA에 maxTouchPoints=0 → `desktop`
  - 안드로이드 크롬, 맥 Safari → `OTHER`
  - `pushCapable` = `hasPushManager && hasNotification && (platform!=='ios' || (standalone && !oldIos))`
- [ ] **Step 3:** 실행 → FAIL
- [ ] **Step 4: 구현.** 우선순위는 spec 5.2를 따른다: standalone → 앱 안 → iOS 비Safari → iOS Safari → 나머지. iOS 버전은 `OS (\d+)_(\d+)`로 읽는다. iPadOS UA는 `Version/(\d+)\.(\d+)`로 읽는다.
- [ ] **Step 5:** 실행 → PASS
- [ ] **Step 6: 커밋** `feat(onboarding): 환경 감지와 화면 분기 (1단계 재사용)`

---

### Task 5: PWA (manifest, 아이콘, Service Worker)

**Files:**
- Create: `apps/web/public/icon-180.png`, `icon-192.png`, `icon-512.png`, `icon.svg`(원본: `var(--primary)` 값 단색 배경 + "교")
- Create: `apps/web/src/sw.ts`, `apps/web/src/lib/push-payload.ts`
- Modify: `apps/web/vite.config.ts` (VitePWA `strategies:'injectManifest'`, `srcDir:'src'`, `filename:'sw.ts'`, manifest), `apps/web/index.html`
- Test: `apps/web/src/lib/push-payload.test.ts`

**Interfaces:**
- Produces:
  - `type PushPayload = { title: string; body: string; url: string; badge?: number }`
  - `parsePushPayload(data: unknown): PushPayload`. 깨진 값이면 `{ title: t('push.fallback.title'), body: '', url: '/check?from=push' }`
  - manifest: `name:'교환독서'`, `short_name:'교환독서'`, `display:'standalone'`, `start_url:'/'`, `scope:'/'`, `theme_color`/`background_color` = `--canvas` 값(`#0a0d3a`). manifest JSON은 CSS 변수를 못 쓰므로 tokens.css와 같은 값을 `src/styles/tokens.ts`에 상수로 한 번만 두고 둘 다 거기서 가져온다.

- [ ] **Step 1: 실패하는 테스트.** `parsePushPayload({title:'a',body:'b',url:'/x',badge:3})` → 그대로, `parsePushPayload('not json')` → fallback, `parsePushPayload({title:'a'})` → `body:''`, `url:'/check?from=push'`. `url`이 `http`로 시작하는 외부 주소면 → `'/check?from=push'` (다른 사이트로 열리지 않게)
- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3: 구현.** `parsePushPayload`를 만든다. `sw.ts`는 precache(`self.__WB_MANIFEST`)와 네비게이션 폴백을 `index.html`로 둔다. `push`에서는 `showNotification(title,{body,data:{url},icon:'/icon-192.png'})`를 호출하고, `badge`가 있으면 `navigator.setAppBadge`를 부른다. `notificationclick`에서는 같은 origin 창을 focus한 뒤 navigate하고, 없으면 `clients.openWindow(url)`를 부른다.
- [ ] **Step 4: index.html.** `apple-touch-icon`(180), `apple-mobile-web-app-capable=yes`, `apple-mobile-web-app-title=교환독서`, `apple-mobile-web-app-status-bar-style=black-translucent`, `theme-color`, viewport `viewport-fit=cover`를 넣는다.
- [ ] **Step 5:** `npm test -w apps/web` PASS. `npm run build -w apps/web` 후 `dist/manifest.webmanifest`와 `dist/sw.js`가 있는지 확인한다.
- [ ] **Step 6: 커밋** `feat(pwa): manifest·아이콘·Service Worker (push, notificationclick, 오프라인)`

---

### Task 6: DB — members·push_subscriptions·RLS·pgTAP

**Files:**
- Create: `supabase/config.toml` (`supabase init`), `supabase/migrations/<ts>_0001_members.sql`, `<ts>_0002_push_subscriptions.sql`, `<ts>_0003_rls_phase0.sql`, `supabase/seed.sql`
- Test: `supabase/tests/phase0_members_push.test.sql`
- Create: `apps/web/src/lib/database.types.ts` (생성)

**Interfaces:**
- Produces (SQL):
  - enum `member_role('admin','member')`, `member_status('pending','active')`. 값이 db-schema와 다르면 db-schema를 따른다.
  - `members`, `push_subscriptions`는 `docs/db-schema.md` 3장 정의를 그대로 쓴다.
  - `handle_new_user()` trigger on `auth.users` after insert:
    - `display_name = left(coalesce(nullif(meta->>'full_name',''), nullif(meta->>'name',''), split_part(email,'@',1)), 20)`
    - `locale = case when meta->>'locale' in ('ko','en') then meta->>'locale' else 'ko' end`
    - `status='pending'`, `role='member'`
  - `is_active_member() returns boolean`, `is_admin() returns boolean` (security definer, stable, `search_path=''`)
  - `save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text) returns bigint` (security definer). `auth.uid()`가 null이면 예외를 낸다. 같은 endpoint 행을 누가 가졌든 지우고 본인 행을 INSERT한다.
  - 권한: `members`는 `revoke update`, `grant update (display_name, locale, installed_at, push_tested_at)`, SELECT 정책은 `id = auth.uid() or is_active_member()`, UPDATE 정책은 `id = auth.uid()`. `push_subscriptions`는 SELECT/DELETE `member_id = auth.uid()`, 직접 INSERT도 본인만 (RPC가 기본 경로).

- [ ] **Step 1: 실패하는 pgTAP 테스트.** 가상 유저 보리(pending), 모모(active)를 `auth.users`에 넣고 `set local role authenticated` + `request.jwt.claims`로 전환한다.
  - 트리거: 보리 가입 → `members`에 `status='pending'`, `display_name='보리'` 1행
  - 메타데이터에 이름이 없을 때 → 이메일 앞부분, 21자 이상이면 20자로 자름
  - 보리로 `select count(*) from members` = 1 (자기 행만)
  - 보리가 자기 `role`을 `'admin'`으로 UPDATE → `throws_ok` (권한 거부)
  - 보리가 모모 행 `display_name` UPDATE → 0행 변경
  - 보리가 자기 `locale='en'` UPDATE → 성공
  - 모모로 `save_push_subscription('https://e/1',…)` 후 보리로 같은 endpoint 저장 → 행 1개, 주인은 보리
  - 보리로 `select * from push_subscriptions` → 모모 행 안 보임
  - 익명(anon)으로 `save_push_subscription` → `throws_ok`
- [ ] **Step 2:** `npm run db:start && npm run db:reset && npm run db:test` → FAIL
- [ ] **Step 3: 마이그레이션 3개를 구현한다.** seed에는 가상 닉네임 5명을 `auth.users` + 트리거 경유로 넣고, 보리는 `role='admin', status='active'`로 갱신한다.
- [ ] **Step 4:** `npm run db:reset && npm run db:test` → 전부 ok
- [ ] **Step 5:** `supabase gen types typescript --local > apps/web/src/lib/database.types.ts`, `npm run typecheck` 통과
- [ ] **Step 6: 커밋** `feat(db): members·push_subscriptions·RLS (0단계) + pgTAP`

---

### Task 7: Edge Function `send-push`

**Files:**
- Create: `supabase/functions/_shared/push-i18n.ts`, `supabase/functions/_shared/push-result.ts`, `supabase/functions/send-push/index.ts`
- Test: `supabase/functions/_shared/push-i18n.test.ts`, `push-result.test.ts`

**Interfaces:**
- Consumes: `push_subscriptions`, `members.locale` (Task 6), `PushPayload` 형태 (Task 5와 같은 필드)
- Produces:
  - `pushText(kind: 'test', locale: 'ko'|'en'): { title: string; body: string }`. ko는 `{ title: '교환독서', body: '알림이 잘 와요! 📚' }`, en은 `{ title: 'Book Relay', body: 'Notifications work! 📚' }`
  - `classifyPushResponse(status: number): 'ok' | 'gone' | 'failed'` (2xx→ok, 404·410→gone, 나머지→failed)
  - HTTP `POST /send-push` 요청 `{ kind: 'test', delaySeconds?: 0 | 10 }` → `200 { sent: number, removed: number, failed: number }`. 잘못된 입력이면 `400 { error: 'bad_request' }`, JWT가 없으면 401 (게이트웨이)
- 동작: 호출자 `auth.uid()`의 구독만 대상으로 한다 (사용자 JWT로 만든 클라이언트로 읽음). 삭제와 `last_ok_at` 갱신은 service_role 클라이언트로 한다. `delaySeconds=10`이면 응답 전에 10초 기다린다. payload `url`은 `'/check?from=push'`, `badge`는 1이다.

- [ ] **Step 1: 실패하는 테스트.** `pushText('test','en').body === 'Notifications work! 📚'`, ko/en 키 집합이 같은지, `classifyPushResponse(201)==='ok'`, `(410)==='gone'`, `(404)==='gone'`, `(500)==='failed'`, `(429)==='failed'`
- [ ] **Step 2:** `npm run test:functions` → FAIL
- [ ] **Step 3: `_shared` 2개와 `send-push/index.ts`를 구현한다.** 웹 푸시 라이브러리는 Context7로 확인해서 고른다. Deno 호환과 VAPID 서명이 되어야 한다. 구독 0개면 `{sent:0,removed:0,failed:0}`을 반환한다.
- [ ] **Step 4:** `npm run test:functions` → PASS. 로컬 확인: `supabase functions serve --env-file supabase/.env.local` 후 seed 유저 JWT로 `curl -X POST .../send-push -d '{"kind":"test"}'` → `{"sent":0,...}`. 잘못된 body `{"kind":"x"}` → 400
- [ ] **Step 5: 커밋** `feat(push): send-push 함수 (본인 기기, 10초 지연, 만료 구독 정리)`

---

### Task 8: Edge Function `book-search`

**Files:**
- Create: `supabase/functions/_shared/library-normalize.ts`, `supabase/functions/_shared/fixtures/` (정보나루 srchBooks·srchDtlList·keywordList, 국중도 seoji 응답 JSON 표본)
- Create: `supabase/functions/book-search/index.ts`
- Test: `supabase/functions/_shared/library-normalize.test.ts`

**Interfaces:**
- Produces:
  - `type NormalizedBook = { title: string; author: string | null; publisher: string | null; isbn13: string | null; coverUrl: string | null; pubDate: string | null; kdc: string | null; pageCount: number | null; description: string | null }`
  - `normalizeSearch(raw: unknown): NormalizedBook[]` (정보나루 `response.docs[].doc`)
  - `normalizeDetail(raw: unknown): NormalizedBook | null` (정보나루 `response.detail[0].book`)
  - `normalizeKeywords(raw: unknown): { word: string; weight: number }[]` (정보나루 `response.items[].item`)
  - `normalizeNl(raw: unknown): NormalizedBook | null` (국중도 `docs[0]`: `TITLE, AUTHOR, PUBLISHER, EA_ISBN, KDC, PAGE, PUBLISH_PREDATE, TITLE_URL`)
  - `detectUpstreamError(raw: unknown): string | null` (정보나루 `response.error` 등 한도·키 오류 메시지)
  - HTTP `POST /book-search` 요청 `{mode:'search', query}` | `{mode:'detail'|'keywords'|'nl', isbn}` → `200 { normalized, raw }`. 정규화 결과가 비면 `normalized: []` 또는 `null`. 상위 API가 실패하면 `502 { error: 'upstream', detail }`. 입력이 잘못되면 `400 { error: 'bad_request' }` (빈 query, ISBN이 숫자 10/13자리가 아님)
  - 호출 주소: `http://data4library.kr/api/srchBooks?authKey&title&pageSize=10&format=json`, `srchDtlList?authKey&isbn13&loaninfoYN=N&format=json`, `keywordList?authKey&isbn13&additionalYN=N&format=json`, `https://www.nl.go.kr/seoji/SearchApi.do?cert_key&result_style=json&page_no=1&page_size=1&isbn`. 실제로 쓰기 전에 공식 문서로 경로와 필드명을 다시 확인하고, 다르면 고친 뒤 spec 9장 메모에 반영한다.

- [ ] **Step 1: 표본 준비.** 공식 문서의 예시 응답으로 fixtures를 만든다 (실제 키가 생기면 E2~E7에서 받은 응답으로 교체). 빈 결과 표본과 오류 표본(`{"response":{"error":"..."}}`)도 넣는다.
- [ ] **Step 2: 실패하는 테스트.**
  - 검색 표본 → 1개 이상, 첫 항목 `title`·`isbn13`(13자리)·`coverUrl`이 채워짐
  - 빈 문자열 `bookImageURL` → `coverUrl: null`
  - 빈 결과 표본 → `[]`, 오류 표본 → `detectUpstreamError`가 문자열 반환, `normalizeSearch`는 `[]`
  - 상세 표본 → `kdc`가 `class_no` 값
  - 키워드 표본 → `weight`가 number
  - 국중도 표본 → `PAGE: "320 p."` 같은 값에서 `pageCount: 320`, `KDC` 채워짐
  - `normalizeSearch(null)`, `normalizeSearch('x')` → `[]` (예외 없음)
- [ ] **Step 3:** `npm run test:functions` → FAIL
- [ ] **Step 4: 정규화 함수와 `index.ts`를 구현한다.** 키는 `Deno.env.get('DATA4LIBRARY_KEY' | 'NL_KEY')`로 읽고, 응답과 로그에 키나 키가 든 URL을 넣지 않는다.
- [ ] **Step 5:** `npm run test:functions` → PASS. 로컬 `functions serve`에서 `{mode:'search',query:''}` → 400
- [ ] **Step 6: 커밋** `feat(books): book-search 함수 (정보나루 검색·상세·키워드, 국중도 보완)`

---

### Task 9: 점검 페이지 `/check`

**Files:**
- Create: `apps/web/src/lib/supabase.ts`, `apps/web/src/lib/auth.ts`, `apps/web/src/lib/push.ts`, `apps/web/src/lib/report.ts`
- Create: `apps/web/src/pages/Check.tsx`, `apps/web/src/pages/check/{EnvSection,AuthSection,PushSection,SafariSection,BookSection}.tsx`
- Modify: `apps/web/src/i18n/ko.ts`, `en.ts` (`check.*` 키)
- Test: `apps/web/src/lib/push.test.ts`, `report.test.ts`, `apps/web/src/pages/Check.test.tsx`

**Interfaces:**
- Consumes: `detectEnv`/`onboardingScreen`/`readEnvInput` (Task 4), `t` (Task 3), `save_push_subscription` RPC와 `Database` 타입 (Task 6), `send-push` (Task 7), `book-search` (Task 8)
- Produces:
  - `supabase.ts`: `export const supabase = createClient<Database>(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)`
  - `auth.ts`: `signInWithGoogle(): Promise<void>` (리다이렉트, `redirectTo: origin + '/check'`), `sendEmailCode(email): Promise<void>` (`options.data.locale` 전달), `verifyEmailCode(email, code): Promise<'ok'|'wrong_or_expired'>`, `signOut()`
  - `push.ts`: `urlBase64ToUint8Array(base64url: string): Uint8Array`, `enablePush(): Promise<'subscribed'|'denied'|'unsupported'|'needs_login'>`, `sendTestPush(delaySeconds: 0|10): Promise<{sent:number; removed:number; failed:number}>`, `setBadge(n: number): Promise<'ok'|'unsupported'>`
  - `report.ts`: `formatCheckReport(s: CheckState): string`. `CheckState = { env: Env; screen: {screen: Screen; oldIos: boolean}; userAgent: string; permission: NotificationPermission|'unsupported'; loggedIn: boolean; lastPush?: {sent:number; removed:number; failed:number}; lastSearch?: {query:string; count:number; error?:string} }`
- 화면 순서 (spec 5.1 [내 결정]): 환경 → 로그인 → 알림(+[받았어요]) → 배지 → Safari로 → 책 검색 → [점검 결과 복사]
- 진입 시 로그인 상태면 `members`의 `locale = currentLocale()`로 바꾸고, standalone이고 `installed_at`이 null이면 now()로 채운다. [받았어요]를 누르면 `push_tested_at = now()`.
- [Safari로 열기]는 `x-safari-https://` + `location.host + '/check'`, [주소 복사하기]는 `navigator.clipboard.writeText(origin + '/check')`.
- 오프라인(A5): `navigator.onLine === false`이거나 `offline` 이벤트가 오면 `/`와 `/check` 위쪽에 `common.offline` 배너("인터넷에 연결되면 다시 보여 드릴게요")를 띄운다. 테스트: `Check.test.tsx`에 offline 이벤트를 보내면 배너가 보이는 케이스를 추가한다.
- 책 검색 결과 줄을 탭하면 detail·keywords·nl을 차례로 호출하고, 각 `raw`를 `<pre>`에 접어서 보여 준다.

- [ ] **Step 1: 실패하는 단위 테스트**
  - `urlBase64ToUint8Array('AQAB')` → `Uint8Array [1,0,1]`, `-`/`_`가 섞인 값과 padding 없는 값도 처리
  - `formatCheckReport`: 결과에 `screen: A`, `iOS 17.2`, `standalone: no`, `permission: default`, 그리고 UA 전체가 줄 단위로 들어감. 이메일 등 개인정보는 넣지 않음
- [ ] **Step 2: 실패하는 화면 테스트** (`Check.test.tsx`, lib 모듈은 `vi.mock`)
  - 로그아웃 상태 → [알림 켜기] `disabled` + `check.push.needsLogin` 문구 보임
  - 로그인 상태에서 `Notification.permission='denied'` → [알림 켜기]를 누르면 `requestPermission`이 호출되지 않고 `check.push.deniedHelp` 문구가 보임 (Review Focus 1)
  - `verifyEmailCode`가 `'wrong_or_expired'` → `check.auth.codeWrong` 문구가 보이고 입력칸이 비어 다시 입력 가능 (Review Focus 2)
  - `sendTestPush` → `{sent:0,...}`이면 `check.push.noDevice` ("먼저 알림을 켜 주세요") (Review Focus 4)
  - `navigator.setAppBadge`가 없을 때 → 배지 버튼 `disabled` + `check.badge.unsupported`, 클릭해도 예외 없음 (Review Focus 5)
  - book-search가 `[]` → `check.book.empty`, 502 → `check.book.unavailable` (Review Focus 3)
  - 감지 결과 영역에 `onboardingScreen` 결과 `A`가 표시됨 (인스타 UA 주입)
- [ ] **Step 3:** `npm test -w apps/web` → FAIL
- [ ] **Step 4: lib 4개와 섹션 컴포넌트를 구현한다.** 버튼 높이는 44px 이상으로 한다. 친구가 누르는 버튼 문구는 쉬운 말로, 감지 결과 줄은 기술 값 그대로 둔다 (spec 5.1).
- [ ] **Step 5:** `npm test -w apps/web && npm run typecheck && npm run lint` → 통과
- [ ] **Step 6: 로컬 수동 확인.** `npm run db:start`, `functions serve`, `npm run dev -w apps/web`. 데스크톱 브라우저 375px에서 `/check`를 열고 이메일 코드 로그인(로컬 Inbucket에서 코드 확인) → 책 검색(키가 없으면 502 안내가 뜨는지)을 확인한다.
- [ ] **Step 7: 커밋** `feat(check): 0단계 점검 페이지 (환경·로그인·알림·배지·Safari·책 검색·결과 복사)`

---

### Task 10: CI/CD와 설정 문서

**Files:**
- Create: `.github/workflows/ci.yml`, `.github/workflows/deploy-web.yml`
- Create: `docs/setup.md`
- Modify: `docs/phase0-checklist.md` (상단 "준비물"에 주소·점검 페이지 경로 `/check`·[10초 뒤] 사용법, 진행 순서 C → B 메모)

**Interfaces:**
- `ci.yml` (on: pull_request, push to main): checkout(fetch-depth 0) → gitleaks(`gitleaks/gitleaks-action@v2`) → setup-node(lts) → `npm ci` → `npm run typecheck` → `npm run lint` → `npm test` → `denoland/setup-deno@v2`(deno 2.x) → `npm run check:functions` → `npm run test:functions`. pgTAP job: `supabase/setup-cli` → `supabase start` → `supabase db reset` → `supabase test db`
- `deploy-web.yml` (on: push to main, `workflow_dispatch`): `npm ci` → `npm run build -w apps/web` (env: GitHub Secrets의 `VITE_*` 3개) → `npx wrangler pages deploy apps/web/dist --project-name=${{ vars.CF_PAGES_PROJECT }}` (secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`). 빌드 후 시크릿 grep 단계: `dist/`에 `service_role`, `VAPID_PRIVATE`, `DATA4LIBRARY`, `NL_KEY`가 나오면 실패시킨다.
- `docs/setup.md`: Lois가 따라 할 순서를 체크박스로 적는다.
  1. Pages 프로젝트 이름 정하기 → 주소 `https://<이름>.pages.dev`
  2. Supabase 프로젝트 만들기 (서울 리전), URL·anon 키 기록
  3. Auth URL 설정 (Site URL과 Redirect URL에 pages.dev 주소 + `/check`)
  4. Google Cloud OAuth 클라이언트 만들기 (리다이렉트 = Supabase 콜백)
  5. 이메일 템플릿을 `{{ .Token }}` 코드 방식으로 바꾸기
  6. VAPID 키 만들기 (`npx web-push generate-vapid-keys`)
  7. 함수 시크릿 등록 (`supabase secrets set`)
  8. `supabase link` → `db push` → `functions deploy send-push book-search`
  9. GitHub Secrets/Variables 등록
  10. Cloudflare API 토큰 만들기 (Pages 편집 권한만)
  11. 첫 관리자 지정 SQL (`update members set role='admin', status='active' where id = '<내 uid>'`)

- [ ] **Step 1: 워크플로 2개와 문서를 작성한다.**
- [ ] **Step 2: 로컬 검증.** `npx actionlint` 같은 도구가 있으면 쓰고, 없으면 YAML 문법만 확인한다. 전체 로컬 검사 `npm run typecheck && npm run lint && npm test && npm run check:functions && npm run test:functions && npm run db:test` → 통과
- [ ] **Step 3: 커밋** `ci: CI(타입·린트·테스트·pgTAP·gitleaks)와 Pages 배포 + 설정 문서`

---

### Task 11: 원격 연결·배포·첫 실기기 확인 (Lois와 함께, 수동)

**Interfaces:**
- Consumes: Task 10의 `docs/setup.md`

- [ ] **Step 1: Lois 확인 후 push.** "main과 feat/phase0-skeleton을 GitHub에 push해도 될까요?" 승인을 받으면 `git push -u origin main feat/phase0-skeleton` → PR 생성 → CI가 초록인지 확인
- [ ] **Step 2: Lois가 `docs/setup.md` 1~11을 진행한다** (계정·키는 Lois만 다룬다). Supabase 원격 `db push`와 `functions deploy`는 Lois 확인 후에 실행한다.
- [ ] **Step 3: Lois 승인 후 PR merge** → `deploy-web` 성공 → `https://<이름>.pages.dev/check` 응답 200
- [ ] **Step 4: 배포 번들 시크릿 확인 (E8).** 배포 주소에서 JS를 받아 키 이름·값 grep → 0건
- [ ] **Step 5: Lois 폰으로 A1~A3, C1, B1~B3을 진행하고** 결과를 `docs/phase0-checklist.md`에 기록한다 (spec 7장 완료 기준). 나머지 항목은 Lois와 친구들이 이어서 진행한다.
