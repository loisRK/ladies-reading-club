-- 책장·책 상세가 친구의 변경을 바로 보도록 책 관련 표를 Realtime 에 올린다.
-- (RLS 가 그대로 적용되어 active 멤버에게만 전달된다.)
alter publication supabase_realtime add table public.books, public.requests, public.reads, public.events;
