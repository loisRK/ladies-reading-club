-- 책 테이블 RLS와 권한. 읽기는 승인된(active) 멤버만, 쓰기는 전부 RPC(security definer)로만.
-- 원격 프로젝트는 API 권한 자동 부여가 꺼져 있으므로 모든 권한을 명시한다.
alter table public.books         enable row level security;
alter table public.requests      enable row level security;
alter table public.reads         enable row level security;
alter table public.events        enable row level security;
alter table public.book_genres   enable row level security;
alter table public.book_keywords enable row level security;
alter table public.kdc_classes   enable row level security;

create policy books_select         on public.books         for select to authenticated using (public.is_active_member());
create policy requests_select      on public.requests      for select to authenticated using (public.is_active_member());
create policy reads_select         on public.reads         for select to authenticated using (public.is_active_member());
create policy events_select        on public.events        for select to authenticated using (public.is_active_member());
create policy book_genres_select   on public.book_genres   for select to authenticated using (public.is_active_member());
create policy book_keywords_select on public.book_keywords for select to authenticated using (public.is_active_member());
-- KDC 이름표는 공개 정보라 로그인한 누구나 읽음
create policy kdc_classes_select   on public.kdc_classes   for select to authenticated using (true);

revoke all on public.books, public.requests, public.reads, public.events,
              public.book_genres, public.book_keywords, public.kdc_classes
  from anon, authenticated;
grant select on public.books, public.requests, public.reads, public.events,
                public.book_genres, public.book_keywords, public.kdc_classes
  to authenticated;

-- service_role (Edge Function: enrich-book 등). RLS를 우회하지만 테이블 권한은 필요하다.
revoke all on public.books, public.requests, public.reads, public.events,
              public.book_genres, public.book_keywords, public.kdc_classes
  from service_role;
grant select on public.kdc_classes to service_role;
grant select, insert, update, delete on public.book_genres, public.book_keywords to service_role;
grant select on public.books to service_role;
grant update (kdc_code, metadata_source, metadata_raw, enriched_at) on public.books to service_role;
