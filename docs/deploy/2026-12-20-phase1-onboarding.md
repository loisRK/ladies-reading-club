# 1단계-2 온보딩·승인·알림 발신함 — 원격 반영 체크리스트

> Lois가 직접 확인하며 하나씩 진행한다. **반영 전엔 어느 명령도 원격에 실행하지 않았다.**
> 값 자리는 `<…>`로 비워 뒀다. 실제 키·프로젝트 ref는 이 문서에 적지 않는다.
> 각 단계 맨 아래 "되돌리기" = 문제가 생기면 이렇게 원래대로.
> **순서를 지킨다.** Vault 등록(5번)은 알림 설정 중 맨 마지막에: 3번(대기 중인 알림 정리)과 4번(함수·비밀 값)이 끝난 뒤에 한다. 6번(로그인 주소)은 7번(웹 배포) 앞에 한다.

## 0. 시작 전 확인
- [ ] 로컬에서 `supabase db reset && supabase test db`, 앱 `npm test`·`typecheck`·`lint`가 통과한 상태 (검증 결과는 작업 보고서에 있음)
- [ ] `feat/phase1-onboarding` 이 main에 합쳐질 준비가 됐다 (합치기 전에 Lois 확인)

## 1. 운영 DB에서 내 계정이 관리자인지 확인
Supabase 대시보드 → SQL Editor:
```sql
select id, display_name, role, status from public.members where role = 'admin';
```
- [ ] Lois 행이 `role='admin'`, `status='active'` 로 나온다. (아니면 승인 알림을 받을 사람이 없다.)
- 되돌리기: 읽기만 하는 단계라 되돌릴 것 없음. 값이 틀리면 `update public.members set role='admin', status='active' where id='<내 id>';`

## 2. DB 올리기 (마이그레이션 0010~0012)
`supabase db push`는 **합쳐진 main 브랜치에서** 실행한다 (feat 브랜치에서 올리지 않는다).
```bash
supabase link --project-ref <프로젝트 ref>   # 처음 한 번
supabase db push                             # 0010, 0011, 0012 세 개가 올라간다고 나오는지 확인
```
- [ ] 목록에 `0010_member_shipping`, `0011_onboarding_outbox`, `0012_outbox_dispatch` 세 개만 보인다
- [ ] `pg_net`·`pg_cron` 확장이 만들어지지 않는다는 오류가 나면: 대시보드 → Database → Extensions 에서 둘을 켠 뒤 다시 `db push`
- 되돌리기: 마이그레이션에 "되돌리기 파일"은 없다. 아직 쓰는 사람이 없을 때만, SQL Editor에서 역순으로 지운다 (0012 → 0011 → 0010).
  ```sql
  -- 0012
  select cron.unschedule('outbox-retry');
  drop trigger push_outbox_dispatch on public.push_outbox;
  drop function public.retry_outbox(), public._dispatch_outbox(bigint), public._push_outbox_dispatch(),
    public.claim_outbox(bigint), public.finish_outbox(bigint, public.outbox_status, text);
  -- 0011
  alter publication supabase_realtime drop table public.members;
  drop function public.finish_onboarding(), public.approve_member(uuid), public.admin_member_overview(),
    public._enqueue_push(uuid, public.push_kind, jsonb);
  drop table public.push_outbox;
  drop type public.outbox_status, public.push_kind;
  alter table public.members drop column onboarded_at;
  -- 0010
  drop function public.save_shipping(text, text, text, text), public.clear_shipping(), public._trim_ws(text);
  drop table public.member_shipping;
  ```
  그다음 기록을 되돌려 놓는다 (다음 `db push`가 다시 올릴 수 있게). 지운 마이그레이션마다 한 번씩:
  ```bash
  supabase migration repair --status reverted 20261220000003
  supabase migration repair --status reverted 20261220000002
  supabase migration repair --status reverted 20261220000001
  ```

## 3. 대기 중인 알림 정리 (Vault에 값을 넣기 **전에**)
Vault 값이 들어가면, 그 전에 쌓인 `pending`·`failed` 행(시도 3번 미만)이 **전부 한꺼번에** 발송된다 (재시도에 오래된 행 제한이 없다). 먼저 확인:
```sql
select count(*) from public.push_outbox where status in ('pending','failed');
```
- [ ] 0이면 다음 단계로.
- [ ] 0이 아니면 (예: 테스트 중 쌓인 행), 보내지 않을 행을 건너뜀 처리한다 (`skipped` 는 다시 안 보낸다):
  ```sql
  update public.push_outbox
     set status = 'skipped', last_error = 'pre-deploy cleanup'
   where status in ('pending','failed');
  ```
- 되돌리기: 없음. 이 정리는 옛 알림을 일부러 버리는 것이라, 어떤 행이 원래 `pending`이었고 `failed`였는지 구분이 남지 않아 정확히 되돌릴 수 없다. 옛 알림은 어차피 보낼 필요가 없다.

## 4. 비밀 값 만들고 함수에 등록·올리기
**4-1. 공유 비밀 값 만들기** (터미널에 나온 값을 메모장에 잠깐 복사해 둔다. 저장소·채팅에 붙이지 않는다.)
```bash
openssl rand -hex 32
```
이 **같은 값**이 두 곳에 들어간다: 아래 `OUTBOX_SECRET`, 그리고 5번 Vault의 `outbox_secret`.

**4-2. 함수 비밀 값 등록 + 함수 올리기**
```bash
supabase secrets set OUTBOX_SECRET=<4-1에서 만든 값>
supabase functions deploy send-push
```
- [ ] `supabase secrets list` 에 `OUTBOX_SECRET` 이 보인다 (값은 해시로만)
- 되돌리기: 비밀 값 → `supabase secrets unset OUTBOX_SECRET`. 함수 → 이전 코드로 `git checkout <이전 커밋> -- supabase/functions/send-push` 후 다시 `supabase functions deploy send-push`.

## 5. Vault에 값 넣기 (마지막에 한다)
Vault가 채워져야 DB가 알림을 보내기 시작한다. 함수와 비밀 값이 준비된 **뒤에** 넣어서, 준비 전엔 발송이 조용히 멈춰 있게 한다. (SQL Editor)
```sql
select vault.create_secret('https://<프로젝트 ref>.supabase.co/functions/v1/send-push', 'outbox_function_url');
select vault.create_secret('<4-1에서 만든 같은 값>', 'outbox_secret');
select vault.create_secret('<이 프로젝트의 anon(공개) 키>', 'outbox_auth');
```
- `outbox_function_url` = 위 형태의 send-push 주소 (`<프로젝트 ref>` 자리에 이 프로젝트 ref)
- `outbox_auth` = 이 프로젝트의 **anon(public) 키**. 대시보드 → Project Settings → API. **service_role 키가 아니다.**
- [ ] 확인 (값은 안 보이게 이름만): `select name from vault.secrets where name like 'outbox_%';` → 3개
- 되돌리기: 값을 잘못 넣었으면 지우고 다시 — `delete from vault.secrets where name in ('outbox_function_url','outbox_secret','outbox_auth');` 후 다시 넣기. (Vault가 비면 발송이 조용히 멈추고, 행은 `pending`으로 남는다.)

## 6. 로그인 되돌아올 주소 추가 (웹 배포 **전에**)
구글 로그인이 이제 `/check` 대신 `/` 로 돌아온다. 허용 목록에 없으면 배포 뒤 구글 로그인이 깨진다.
- [ ] Supabase 대시보드 → Authentication → URL Configuration → Redirect URLs 에 `<운영 주소>/` 추가 (끝의 `/` 포함)
- [ ] 기존 `<운영 주소>/check` 항목은 지우지 않는다
- 되돌리기: 추가한 항목을 목록에서 지운다.

## 7. 웹 배포
- [ ] main에 merge → GitHub Actions `deploy-web` 이 자동 배포 (merge 전에 Lois 확인)
- [ ] Actions가 초록색으로 끝나고 `<운영 주소>` 가 열린다
- 되돌리기: Cloudflare Pages → Deployments 에서 이전 배포를 "Rollback", 또는 main에서 merge를 `git revert` 후 다시 배포.

## 8. 폰으로 테스트 (Lois 폰 + 테스트용 새 계정)
- [ ] 새 계정으로 로그인 → 온보딩 끝까지 → 승인 대기 화면
- [ ] Lois(관리자) 폰에 "가입 대기" 알림이 온다
- [ ] 관리 화면에서 [승인] → 새 계정 폰에 "승인됐어요" 알림이 오고, 대기 화면이 새로고침 없이 홈으로 바뀐다
- [ ] 결과를 `docs/phase0-checklist.md` G 표에 적는다
- 되돌리기: 테스트 계정은 대시보드 → Authentication → Users 에서 삭제 (members·배송 정보·알림 행은 함께 지워진다).

## 9. 발신함 상태 확인
```sql
select status, count(*) from public.push_outbox group by 1;
```
- [ ] 위 8번의 알림들이 `sent` 로 나온다. `failed`/`pending` 이 남으면 1~2분 기다려 다시 본다 (1분마다 재시도, 최대 3번). 계속이면 `select id, kind, status, attempts, last_error from public.push_outbox where status <> 'sent';`
- 되돌리기: 읽기만 하는 단계. 계속 실패하는 행을 멈추려면 `update public.push_outbox set status='skipped' where id=<id>;` 그리고 재시도 자체를 멈추려면 `select cron.unschedule('outbox-retry');`
