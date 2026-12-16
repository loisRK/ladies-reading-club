# 설정 순서 (Lois가 직접 하는 일)

위에서부터 순서대로 한다. 끝낸 것은 체크한다.
시크릿은 이 문서나 코드에 적지 않는다. 키 이름만 적는다.

## 정해진 값
| 항목 | 값 |
|---|---|
| Pages 프로젝트 이름 | `ladies-reading-club` (기본 주소 `https://ladies-reading-club.pages.dev`) |
| 앱 주소 (친구들이 쓰는 주소) | `https://lrc.rkkim.com` (Cloudflare 도메인 `rkkim.com`, Pages 프로젝트에 커스텀 도메인으로 연결) |
| GitHub 저장소 변수 | `CF_PAGES_PROJECT` = `ladies-reading-club` |
| Supabase 프로젝트 | `ladies-reading-club` (1단계에서도 그대로 씀) |
| 함수 시크릿 이름 | `DATA4LIBRARY_KEY`, `NL_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` |
| 웹 빌드 값 | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY` (이 3개만) |

아래 `<앱 주소>`는 `https://lrc.rkkim.com` 이다. 홈 화면 아이콘·로그인·알림이 이 주소에 묶이므로 친구들에게는 이 주소만 알려 준다 (pages.dev 주소로 추가한 아이콘은 따로 논다).

배포 방식:
- 웹: GitHub Actions `deploy-web.yml` 만 배포한다. Cloudflare는 GitHub와 연결하지 않는다.
- DB·함수: CI가 아니라 Lois가 손으로 올린다 (8번).

---

## 1. Pages 프로젝트 만들기 (`ladies-reading-club`)
- [ ] 한 번만 실행한다. (Cloudflare 로그인 창이 뜸)
  ```bash
  npx wrangler pages project create ladies-reading-club --production-branch main
  ```
- [ ] 출력된 기본 주소가 `ladies-reading-club.pages.dev` 인지 확인한다
  - `ladies-reading-club.pages.dev`가 아니면 뒤에 글자가 붙은 것이다. 그 주소를 아래 3번에 쓴다.
- [ ] Cloudflare 대시보드에서 GitHub 연결은 하지 않는다.
- [ ] Pages 프로젝트 → Custom domains → `lrc.rkkim.com` 추가 (DNS는 Cloudflare가 자동으로 만든다). 상태가 Active가 될 때까지 기다린다.

## 2. Supabase 프로젝트 만들기
대시보드에서 새 프로젝트를 만든다. 설정은 아래와 같이 한다.
- [ ] 이름 `ladies-reading-club`, 리전 **서울**
- [ ] GitHub integration **끔**
- [ ] Data API **켬**
- [ ] "Automatically grant API access to new tables" **끔** (service_role 권한은 마이그레이션 0004에 직접 적혀 있음)
- [ ] Automatic RLS **켬**
- [ ] 기록: Project URL = `VITE_SUPABASE_URL`, Publishable key(`sb_publishable_...`, 예전 이름 anon key — 둘 다 동작) = `VITE_SUPABASE_ANON_KEY` (Settings → API). **Secret key·service_role은 절대 넣지 않음**
- [ ] 프로젝트 ref(주소 속 영문 20자)와 DB 비밀번호는 비밀번호 관리자에 보관

## 3. Auth URL 설정
Supabase → Authentication → URL Configuration
- [ ] Site URL = `<앱 주소>`
- [ ] Redirect URLs에 추가: `<앱 주소>` 와 `<앱 주소>/check`
- [ ] 로컬 개발용이 필요하면 `http://localhost:5173/check` 도 추가

## 4. Google Cloud OAuth 클라이언트
- [ ] Google Cloud Console → API 및 서비스 → 사용자 인증 정보 → OAuth 클라이언트 ID (웹 애플리케이션)
- [ ] 승인된 JavaScript 원본 = `<앱 주소>`
- [ ] 승인된 리디렉션 URI = `https://<Supabase 프로젝트 ref>.supabase.co/auth/v1/callback` (Supabase 콜백)
- [ ] 발급된 Client ID / Secret을 Supabase → Authentication → Providers → Google에 넣고 켠다

## 5. 이메일 템플릿을 6자리 코드로
- [ ] Supabase → Authentication → Email Templates → **Magic link or OTP** (이미 로그인해 본 사람에게 감)
- [ ] 본문에 링크 대신 `{{ .Token }}` 을 넣는다. 예: `로그인 코드: {{ .Token }}`
- [ ] **Confirm sign up** 도 반드시 같은 방식으로 바꾼다 (처음 로그인하는 사람은 이 메일을 받는다. 안 바꾸면 첫 로그인 때 코드 대신 링크가 감)
- [ ] 메일 제목·본문에 개발 용어를 쓰지 않는다

**메일 발송 준비 (둘 중 하나)** — [제안] 미확정: Lois 결정 필요
기본 메일 서비스는 Supabase 조직 팀원 주소로만 보내고, 다른 주소는 `email_address_not_authorized` 로 실패한다. 프로젝트 전체 발송량도 시간당 몇 통뿐이라, 설정하지 않으면 친구들이 6자리 코드를 받지 못한다. (Supabase 문서 확인함: 대시보드에서 Custom SMTP를 켜면 시간당 한도가 30통으로 바뀐다.)
- [ ] (a) 0단계 동안: 친구 이메일을 Supabase 조직 팀원(Organization → Team)으로 초대한다. 발송량은 시간당 몇 통뿐이다
- [ ] (b) Custom SMTP 설정 (Authentication → Emails → SMTP Settings). 발신 전용 메일 서비스를 쓴다. **[제안] 미확정: Lois 결정 필요**

## 6. VAPID 키 만들기
- [ ] 한 번 실행하고, 나온 두 값을 비밀번호 관리자에 보관한다 (파일로 저장하지 않는다)
  ```bash
  npx web-push generate-vapid-keys
  ```
- [ ] Public Key → `VAPID_PUBLIC_KEY` (함수용), `VITE_VAPID_PUBLIC_KEY` (웹용). 두 값은 같다.
- [ ] Private Key → `VAPID_PRIVATE_KEY` (함수 시크릿에만. 웹에는 절대 넣지 않음)
- [ ] `VAPID_SUBJECT` = `mailto:내 이메일`

## 7. 함수 시크릿 등록
- [ ] 정보나루 키(`DATA4LIBRARY_KEY`), 국중도 키(`NL_KEY`)가 발급돼 있어야 한다 (체크리스트 E1, E6)
- [ ] 값은 셸 기록에 남지 않게, 터미널에서 직접 입력하거나 임시 파일(저장소 밖)로 넣는다
  ```bash
  supabase secrets set DATA4LIBRARY_KEY=... NL_KEY=... \
    VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:...
  ```
- [ ] 확인: `supabase secrets list` (값은 해시로만 보임)

## 8. 연결하고 올리기
- [ ] 한 번만:
  ```bash
  supabase login
  supabase link --project-ref <프로젝트 ref>
  ```
- [ ] DB 올리기: `supabase db push`
- [ ] 함수 올리기: `supabase functions deploy send-push book-search`
- [ ] 함수나 마이그레이션을 바꿀 때마다 직접 다시 올린다 (CI는 올리지 않음)

## 9. GitHub Secrets / Variables 등록
저장소 → Settings → Secrets and variables → Actions
- [ ] Secrets
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`
  - `VITE_VAPID_PUBLIC_KEY`
  - `CLOUDFLARE_API_TOKEN` (10번)
  - `CLOUDFLARE_ACCOUNT_ID` (Cloudflare 대시보드 오른쪽 아래, 또는 `npx wrangler whoami`)
- [ ] Variables
  - `CF_PAGES_PROJECT` = `ladies-reading-club`
- [ ] `VITE_*` 값은 브라우저에 공개돼도 되는 값이다. 그래도 Secrets에 둔다.
- [ ] 서비스 키(`service_role`), `VAPID_PRIVATE_KEY`, 정보나루·국중도 키는 GitHub에 넣지 않는다.

## 10. Cloudflare API 토큰
- [ ] Cloudflare → My Profile → API Tokens → Create Token → Custom token
- [ ] 권한: Account → **Cloudflare Pages → Edit** 하나만
- [ ] 계정 범위는 내 계정만
- [ ] 값을 9번의 `CLOUDFLARE_API_TOKEN` 에 넣는다

## 11. 첫 관리자 지정
앱에서 한 번 로그인해서 `members` 행이 생긴 뒤에 한다.
- [ ] 내 uid 확인: Supabase → Authentication → Users
- [ ] SQL Editor에서 실행:
  ```sql
  update members set role = 'admin', status = 'active' where id = '<내 uid>';
  ```

---

## 끝난 뒤 확인
- [ ] `main`에 합치면 Actions의 `Deploy web`이 돌고 `<앱 주소>/check` 가 열린다
- [ ] PR을 열면 `CI`(타입·린트·테스트·pgTAP·gitleaks)가 돈다
- [ ] 이후 실기기 점검은 `docs/phase0-checklist.md` 를 따른다

## 참고
- CI의 pgTAP 작업은 Docker로 로컬 Supabase를 띄운다. 첫 실행은 이미지를 받느라 몇 분 걸린다.
- gitleaks는 개인 계정의 공개 저장소면 라이선스 키가 필요 없다. 조직 저장소로 옮기면 `GITLEAKS_LICENSE` 가 필요하다.
- 시크릿이 실수로 커밋되면: 해당 키를 즉시 폐기·재발급하고, 그다음에 이력을 정리한다.
