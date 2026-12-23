# 책 정보 자동 수집 — 원격 반영 체크리스트

> Lois가 직접 확인하며 하나씩 진행한다. **각 단계는 Lois 확인 후 실행.** 이 문서 작성 단계에서는 어떤 배포 명령도 원격에 실행하지 않았다.
> 각 단계 맨 아래 "되돌리기" = 문제가 생기면 이렇게 원래대로.
> Supabase CLI는 원격에 `--remote`(또는 `--linked`)를 붙여야 하고, 원격에 쓰는 명령은 확인을 물어본다.
> 운영 주소: `https://lrc.rkkim.com`. 운영 DB에는 마이그레이션 0023까지 올라가 있다. 이번엔 **0024 한 개**가 새로 올라가고, **`enrich-book` 함수를 새로 배포**한다.
> **순서: 함수 → DB → 기존 책 채우기 → merge.** 이유는 아래 각 단계에.

## 0. 시작 전 확인
- [ ] 로컬에서 전체 검사가 통과한 상태
- [ ] PR의 CI(Actions)가 초록색이다
- [ ] 각 단계 전에 Lois 확인
- [ ] 함수 환경변수 이름이 있는지 확인 (값은 출력하지 않는다)
  ```bash
  supabase secrets list
  ```
  - `DATA4LIBRARY_KEY` (정보나루 키)
  - `NL_KEY` (국립중앙도서관 키)
  - `OUTBOX_SECRET` (발신함 호출 비밀값)
  - 이름이 빠진 것이 있으면 DB를 올리기 전에 먼저 등록한다 (`supabase secrets set NAME=값`). **Lois 확인 후 실행.**

## 1. 함수 먼저: enrich-book (Lois 확인 후 실행)
```bash
supabase functions deploy enrich-book --yes
```
- 이유: DB 트리거(2단계)가 새 책이 등록되면 이 함수를 부른다. 함수가 없는 상태에서 DB를 먼저 올리면 등록 직후 수집 호출이 실패하고, 재시도 크론이 나중에 메운다. 함수를 먼저 올리면 처음부터 정상 동작한다.
- 되돌리기: 함수를 삭제하지 않는다. 문제가 있으면 이전 커밋으로 체크아웃해 같은 명령으로 다시 배포. 2단계 트리거를 먼저 drop 해야 등록 흐름에 영향이 없다.

## 2. DB 올리기 (마이그레이션 0024) (Lois 확인 후 실행)
파일: `supabase/migrations/20261223000005_0024_book_enrich.sql`
```bash
supabase db push --linked --dry-run       # 0024 한 개만 나오는지 확인
supabase db push --linked --yes
```
- [ ] dry-run 결과에 `20261223000005_0024_book_enrich` 한 개만 보인다
- [ ] 확인 (SQL Editor, 읽기 전용):
  ```sql
  select tgname from pg_trigger where tgname = 'books_enrich_dispatch';
  select jobname, schedule from cron.job where jobname = 'book-enrich-retry';
  ```
  - 트리거 1행, 크론 1행이 나와야 한다. 크론 주기는 `30 3 * * *` (매일 03:30, pg_cron 기준 시각).
- 이 마이그레이션이 하는 일: `books` 등록 시 수집 트리거(`books_enrich_dispatch`), 수집 결과 저장 함수, 실패 건 재시도 함수 `retry_book_enrichment()`, 재시도 크론(`book-enrich-retry`), `books`에 수집 상태 컬럼 3개. (장르 연결 테이블 `book_genres`는 0005부터 있던 것을 쓴다.)
- 되돌리기 (Lois 확인 후 실행): **수집만 끈다.** SQL Editor에서 아래를 실행한다. 컬럼·함수는 해롭지 않으니 그대로 둔다.
  ```sql
  select cron.unschedule('book-enrich-retry');
  drop trigger if exists books_enrich_dispatch on public.books;
  ```
  필요하면 함수도 내린다 (트리거를 먼저 drop 한 뒤에). 트리거가 남은 채 함수를 내리면 새 책 등록 때 호출이 실패한다.
  ```bash
  supabase functions delete enrich-book --linked
  ```

## 3. 기존 책 채우기 (Lois 확인 후 실행)
2단계 이전에 등록된 책은 트리거가 돌지 않았으므로 한 번 채운다. 재시도 함수를 그대로 쓴다.
```bash
supabase db query --remote --yes "select public.retry_book_enrichment()"
```
- 함수 호출 후 약 1분 기다린 다음 확인한다 (수집은 함수가 비동기로 처리한다).
  ```sql
  select count(*) total,
         count(kdc_code) kdc,
         count(page_count) pages,
         count(enriched_at) enriched
  from public.books
  where status <> 'ARCHIVED';

  select count(*) from public.book_genres;
  ```
- [ ] `total`과 `enriched`가 같아지거나, 차이가 나는 책은 정보나루·국중도에서 찾지 못한 책이다 (책 상세에서 [책 정보 찾기]로 다시 시도 가능).
- [ ] `book_genres`에 행이 생겼다 (장르 칩이 보인다).
- 되돌리기: 채워진 정보는 그대로 둔다. 잘못 채워졌다면 해당 책의 장르·쪽수 값을 비우는 것이 아니라 `book_genres`를 점검한 뒤 Lois와 결정한다. **운영 데이터 수정은 Lois 확인 후에만.**

## 4. 합치기 (**맨 마지막**) (Lois 확인 후 실행)
웹 변경은 화면(장르 칩·완독 딱지)이 들어 있으므로 DB와 함수가 올라간 뒤에 merge한다.
- [ ] PR을 main에 merge (merge 전에 Lois 확인)
- [ ] Actions가 초록색으로 끝나고 `https://lrc.rkkim.com` 이 열린다
- [ ] 책 상세에서 장르 칩이 보이고, 모두 읽은 책에 완독 딱지가 붙는지 확인
- 되돌리기: 웹은 이전 커밋을 main에 되돌리는 PR로 복구한다 (force push 금지).

## 5. 확인 메모
- 실기기에서 확인할 것은 책 상세 화면의 장르 칩과 완독 딱지뿐이다. 결과는 `docs/phase0-checklist.md`에 적는다.
