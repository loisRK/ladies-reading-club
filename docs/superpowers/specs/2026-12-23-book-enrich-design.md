# 책 정보 자동 수집 + 장르 태그 + 완독 딱지 — 설계 (2026-12-23)

## 1. 왜
- 기획안 8장의 결산·장르 시각화(3단계)는 책마다 장르(KDC)·쪽수·키워드가 있어야 만들 수 있다. 지금 운영 책 9권은 전부 ISBN이 있지만 장르·쪽수·키워드는 하나도 없다(`enriched_at` 0권).
- 책등 보기(PR #10·#29)는 이미 쪽수로 두께를 계산한다(`domain/spine.ts` `spineThickness`). 쪽수가 없어 지금은 모든 책이 같은 두께(26px).
- 1단계 MVP 14개 항목 중 남은 마지막 하나.

## 2. 정한 것 (Lois)
- **보이는 곳:** 장르는 **책 상세에 태그로**. 쪽수·키워드는 **모아 두기만** (쪽수는 책등 두께에 저절로 반영).
- **완독 딱지:** 지금 모임 멤버 **모두가 읽은 책**은 책 상세에 완독 딱지.
- **방식:** A안 — 등록(또는 ISBN이 생긴) 뒤 **뒤에서 가져오기**.

## 3. 목표 / 안 하는 것 / 실패로 보는 것
- 목표: ISBN 있는 책은 사람 손 없이 장르·쪽수·키워드가 채워진다. 기존 9권도 채워진다. 실패해도 하루 한 번 다시 시도한다.
- 안 하는 것: 장르·키워드 통계·시각화, 멤버 태그, 장르 필터, 결산 화면 연결(3단계). 키워드는 화면에 안 보임. 직접 입력해 ISBN 없는 책의 장르 직접 고르기([제안], 아래 7장 질문).
- 실패로 보는 것: 등록이 느려지거나 실패함 / 수집 실패가 화면 오류로 보임 / 키가 클라이언트·로그·저장소에 나감 / 주인이 고친 제목·표지 등을 수집이 덮어씀.

## 4. 방법 비교 (Approaches)
| 안 | 내용 | 장점 | 단점 |
|---|---|---|---|
| **A (선택)** | books에 ISBN이 생기면 DB 트리거 → pg_net → Edge Function `enrich-book` → 정보나루 상세·키워드 + 국중도 서지 → 저장. 하루 한 번 재시도 | 등록이 안 느려짐, 어떤 경로든(등록·[책 정보 찾기]) 빠짐없이, 기존 알림 발송 구조(0012)를 그대로 따라 함 | 새 함수·마이그레이션·운영 반영 필요 |
| B | 등록 때 검색 결과의 KDC를 `register_book`에 같이 넘김 | 가장 간단 | 검색 결과엔 쪽수·키워드 없음, [책 정보 찾기]·기존 책은 따로 처리 → 결국 A 일부를 또 만듦 |
| C | 등록 후 앱이 수집 요청 | — | 앱을 닫으면 빠짐, 저장 권한 함수는 A와 똑같이 필요 |

Lois가 A를 고름. DB 문서 9장·기획안 8장의 원래 설계와도 같다.

## 5. 동작

### 5.1 언제 부르나
- `books`에 **ISBN이 생기는 순간**: INSERT(ISBN 있음) 또는 UPDATE로 ISBN이 null → 값(`fill_book_info`). ARCHIVED 책은 안 부름.
- 부르는 방식은 `_dispatch_outbox`(0012)와 같다: vault의 함수 주소·비밀·인증으로 `net.http_post`, 본문 `{ bookId }`, 헤더 `x-outbox-secret`. 트리거 안에서 실패해도 **원래 트랜잭션(등록)은 깨지 않고 경고만**.
- **재시도:** pg_cron 하루 한 번(03:30 UTC = 12:30 KST). 대상 = ISBN 있음, 아직 완료 아님, ARCHIVED 아님, 시도 횟수 < 30, 마지막 시도 20시간 이상 전.
  - 30일인 이유: 신간(모임 책의 약 60%, Lois)은 정보나루에 없고 국중도도 KDC가 비어 있는 경우가 많다(실제 응답 `real-nl-title-new.json`: KDC 빈칸, PAGE만 있음). 납본 정리 뒤 KDC가 붙기까지 몇 주 걸릴 수 있어 한 달 동안 매일 다시 본다. [내 결정]

### 5.2 `enrich-book` (Deno Edge Function, service_role)
1. `x-outbox-secret` 확인(`OUTBOX_SECRET`, send-push와 같은 비교 함수). 틀리면 401.
2. `claim_book_enrichment(bookId)`로 시도 횟수 +1 하고 ISBN을 받음(조건부 UPDATE — 동시에 두 번 불려도 한 번만, 30초 안 재잡기 금지. outbox의 `claim_outbox`와 같은 규칙). 못 잡으면 200 `{ skipped }`.
3. 외부 호출(키는 함수 환경변수, 기존 `book-search`와 같은 키 이름):
   - 정보나루 `srchDtlList`(isbn13) → `class_no`, 쪽수 없음, 책 소개
   - 정보나루 `keywordList`(isbn13) → 키워드·가중치
   - 국중도 서지(ISBN) → `KDC`, `PAGE`
   - 셋 다 동시에, 각각 실패해도 나머지로 진행. ISBN-10은 13으로 바꿔서(기존 `book-search-request.ts` 규칙).
4. 합치기 (순수 함수, `_shared/enrich-merge.ts`):
   - **KDC:** 정보나루 `class_no` 우선, 없으면 국중도 `KDC`. 숫자로 시작하는 값만(`^\d{1,3}(\.\d+)?$`), 빈칸·"null" 무시.
   - **쪽수:** 국중도 `PAGE`를 기존 `parsePageCount`로("xii, 320 p." → 320, "299 p." → 299). 1~5000 밖이면 버림.
   - **키워드:** 정보나루 결과를 가중치 높은 순 **최대 10개**. [내 결정]
5. `save_book_enrichment(...)` 한 번으로 저장 → 200.
6. 외부가 전부 실패하면 저장 없이 마지막 오류만 기록(`finish`), 다음 재시도를 기다림. 응답 본문·로그에 키·원문 안 남김(상태 코드만).

### 5.3 저장 규칙 (`save_book_enrichment`, security definer, service_role만)
- **채우기만, 덮어쓰지 않음:** `kdc_code`·`page_count`는 비어 있을 때만 채운다. 제목·저자·출판사·표지·ISBN은 **절대 안 건드림**.
- `book_genres`: KDC로 depth 1(류: 첫 자리, 예 '8')·depth 2(강: 앞 두 자리, 예 '81')를 `kdc_classes` 이름으로 upsert. 이름표에 없는 코드면 그 depth는 건너뜀. depth 3(목)은 이름표가 없어 저장 안 함.
- `book_keywords(source='library')`: 받은 키워드로 upsert(`on conflict do update weight`). 멤버 태그(source='member')는 안 건드림.
- `metadata_raw`: 세 응답 원문(키 지운 것)을 `{ d4l_detail, d4l_keywords, nl }`로 보관(키워드 재추출·디버깅용, 기획안 8장). `metadata_source`: KDC를 준 쪽('library' | 'nl').
- **완료(`enriched_at = now()`)는 KDC가 생겼을 때.** 쪽수·키워드만 얻은 경우는 저장하되 완료로 치지 않아 계속 재시도(KDC를 기다림). 30회가 지나면 그대로 멈춤(장르 "미분류").
- **events에 안 남김** — 사람의 행동이 아니고 책 상태도 안 바뀜. [내 결정]
- 저장 뒤 books 행이 바뀌므로 Realtime으로 열려 있는 화면도 새로 그림(기존 `books` 구독).

### 5.4 새 칼럼
`books.enrich_attempts smallint not null default 0`, `books.enrich_tried_at timestamptz`, `books.enrich_last_error text` (상태 코드 정도, 개인정보 없음).

### 5.5 기존 9권
마이그레이션이 끝난 뒤 재시도 함수를 한 번 수동 실행(또는 크론 첫 실행을 기다림). 운영 데이터 변경이지만 빈 칸 채우기뿐 — 배포 확인 때 함께 묻는다.

## 6. 화면
### 6.1 장르 태그 (책 상세)
- 위치: 제목·저자 줄 아래, 상태 줄 위. 칩 1~2개: **류 · 강** (예: `문학` `한국문학`). 한/영은 `kdc_classes.name_ko/name_en`, 폰 언어를 따라감.
- 장르가 없으면 **아무것도 안 보임**("미분류" 칩 없음). [내 결정 — 신간이 많아 미분류 칩이 다수 책에 붙으면 지저분함]
- 앱은 `books.kdc_code`(이미 받는 칼럼)와 `kdc_classes`(110행, 한 번 받아 캐시)로 이름을 계산한다. `book_genres`는 3단계 집계용으로만 채움.
- 칩 모양: 시안 v1.1의 작은 칩(배경 `bg-indigo`, 글씨 `text-ink-2`, `rounded-pill`, text-xs~sm). tokens만.

```
 [표지]  주와 연
        청예 · 허블
        (문학) (한국문학)
        📖 Lois 읽는 중
```

### 6.2 완독 딱지 (책 상세)
- 조건(순수 함수 `domain/` 에): **지금 active 멤버 전원이 `readers`에 있음**(돌려 읽기·따로 읽음 둘 다 셈). active 멤버가 2명 미만이면 안 붙임. 멤버가 새로 들어오면 그 사람이 읽기 전까지 딱지가 사라짐(의도된 동작).
- 모양: 표지 위 모서리 또는 제목 옆에 딱지 `🏅 모두 완독` / `🏅 Everyone's read it`. 색은 tokens(green 계열). 정확한 위치는 시안 톤에 맞춰 만드는 사람이 정함.
- 책장·홈에는 안 붙임(이번 범위는 책 상세만).

## 7. Lois 확인이 필요한 것
- 빌더 체크 결과 Lois가 정할 것은 없음. 빌더 질문과 처리:
  - 함수 주소 → 9장의 내 결정(주소에서 바꿔 씀, vault 안 바꿈).
  - 완독 판정에 쓸 멤버 목록 → 상세 화면이 이미 `library.activeMembers`를 받음(`BookDetail.tsx` `members`), 새 조회 없음.
  - KDC 없이 쪽수·키워드만 얻은 책은 매일 세 API를 다시 부름(최대 30회) → 책 수가 적어 그대로 둠. [내 결정]

## 8. 테스트
- Deno: `enrich-merge` — class_no 우선, 국중도 대체, "813.7"→류'8'·강'81', 빈칸·"null"·이상한 값 무시, PAGE 파싱·범위, 키워드 10개 자르기·정렬. 정보나루 상세·키워드는 **실제 응답 fixture로 교체**(지금 fixture는 가정, README 참고) — 키 지우고 저장.
- Deno: 핸들러 — 비밀 틀리면 401, 못 잡으면 skipped, 한쪽 API 실패해도 나머지 저장, 전부 실패면 저장 없이 오류 기록.
- pgTAP: 트리거(INSERT ISBN 있음/없음, UPDATE null→값, 다른 칼럼 UPDATE는 안 부름 — `_dispatch` 대신 호출 기록으로 확인), `claim` 동시·30초·30회 상한, `save`가 기존 값 안 덮어씀·제목 등 안 건드림·genres 류/강·이름표 없는 코드 건너뜀·keywords member 보존·KDC 있을 때만 enriched_at, 재시도 대상 선택, authenticated는 save/claim 실행 불가.
- vitest: 장르 이름 계산(ko/en, 없음 → 빈 배열), 완독 판정(전원/한 명 빠짐/따로 읽음 포함/멤버 1명), 상세 화면에 칩·딱지 표시·미표시.

## 9. 만드는 사람에게 맡기는 것
- 함수 안 파일 나누기, fetch 시간 제한 값(기존 `http.ts` 따름), 딱지 정확한 위치·아이콘.
- **함수 주소 [내 결정]:** 새 vault 항목 없이, 트리거·재시도 함수가 `outbox_function_url`을 읽어 `regexp_replace(v_url, '/send-push$', '/enrich-book')`로 바꿔 쓴다. **vault 값 자체는 안 바꿈**(알림이 깨지지 않게). 운영 값은 `https://<ref>.supabase.co/functions/v1/send-push` 형태(docs/deploy/2026-12-20-phase1-onboarding.md). 바꾼 결과가 `/enrich-book`으로 안 끝나면(주소 형태가 다르면) 설정 없음과 같이 조용히 건너뜀 → 배포 3단계(채워진 수 확인)에서 드러남. 인증 헤더는 `outbox_secret`·`outbox_auth` 그대로.

## 10. 배포 (Lois 확인 후)
1. `supabase functions deploy enrich-book` (키는 이미 함수 환경변수에 있음: 정보나루·국중도·OUTBOX_SECRET)
2. `supabase db push --linked` (새 마이그레이션)
3. 기존 9권 한 번 수집 실행 → 결과 확인(채워진 수)
4. 웹 merge
