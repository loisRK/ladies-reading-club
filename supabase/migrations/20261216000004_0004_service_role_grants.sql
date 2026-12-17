-- 원격 프로젝트는 "새 테이블에 API 권한 자동 부여"를 끄고 만들어서,
-- service_role에게 필요한 권한을 명시적으로 준다. anon에는 아무것도 주지 않는다.
grant select on public.members to service_role;
grant select, update, delete on public.push_subscriptions to service_role;
