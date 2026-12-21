-- 책 관련 네 표가 Realtime 발행(publication)에 들어 있다
begin;
select plan(4);

select ok(exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t), t || ' 가 supabase_realtime 에 있다')
from unnest(array['books', 'requests', 'reads', 'events']) as t;

select * from finish();
rollback;
