# 이어받기 메모 (2026-12-16, 프로젝트 스레드 → CLI)

## 지금까지 한 것
- CLAUDE.md, docs/db-schema.md, docs/phase0-checklist.md 작성 완료. 먼저 이 세 파일과 교환독서앱_기획안.md를 읽을 것.
- 개발은 superpowers 흐름으로 (Lois 지정): brainstorming → writing-plans → TDD → subagent-driven-development.

## 지금 단계: brainstorming (0단계 검증 앱)
Lois에게 제안한 내용 (아직 답 없음):
- 추천안 1 "진짜 앱의 뼈대": CLAUDE.md 폴더 구조대로 apps/web + supabase를 세우고, 0단계 화면은 숨겨진 점검 페이지 하나로.
  - 아이콘·manifest·Service Worker가 있는 빈 앱
  - 점검 페이지: 환경 감지 결과(인스타 안/Safari/홈 화면 앱/iOS 버전), [알림 켜기] [테스트 알림] [배지 3] [구글 로그인] [이메일 코드] [주소 복사] [Safari로 열기], 정보나루 검색창
  - Supabase: push_subscriptions 테이블, send-push / book-search Edge Function
  - 환경 감지 로직은 1단계 온보딩에서 재사용 → TDD
  - 배포: GitHub 저장소 → Cloudflare Pages 자동 배포
- 대안 2 "버리는 시험판": 빠르지만 1단계 때 다시 만들어야 함.
- 다음: Lois가 1번 승인하면 docs/superpowers/specs/2026-12-16-phase0-design.md 작성 → 승인 → writing-plans.

## 주의
- 외부 배포·push, 큰 설계 결정 전엔 Lois 확인.
- 실제 친구 이름 금지, 가상 닉네임(보리·모모·두부·콩이·밤톨)만.
- Lois는 한국어 반말. 변경 전 제안 먼저.
- 필요한 계정: GitHub, Supabase, Cloudflare, Google Cloud(OAuth), 정보나루, 국중도.
