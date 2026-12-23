-- 0024: 책 정보 자동 수집 — 트리거(enrich-book 호출), claim/save/fail, 재시도 크론
begin;
-- 시드의 시험용 책이 있어도 빈 책 표에서 시작한다 (롤백되는 트랜잭션 안)
truncate public.books restart identity cascade;
select plan(43);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000e1', 'bori.enrich@example.com', '{"full_name":"보리"}'),
  ('00000000-0000-0000-0000-0000000000e2', 'momo.enrich@example.com', '{"full_name":"모모"}');
update public.members set status = 'active' where id in
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e2');

-- 시드 값에 기대지 않는다: 이 트랜잭션 안에서 Vault 를 새로 채움
delete from vault.secrets where name in ('outbox_function_url', 'outbox_secret', 'outbox_auth');
select vault.create_secret('http://x.test/functions/v1/send-push', 'outbox_function_url');
select vault.create_secret('test-outbox-secret', 'outbox_secret');
select vault.create_secret('test-anon-key', 'outbox_auth');

-- 큐 기준점
create temp table qm as select coalesce(max(id), 0) m from net.http_request_queue;
create function pg_temp.newq() returns int language sql as
  $$select count(*)::int from net.http_request_queue where id > (select m from qm)$$;
create function pg_temp.mark() returns void language sql as
  $$update qm set m = (select coalesce(max(id), 0) from net.http_request_queue)$$;

-- 1~4. INSERT(ISBN 있음) → enrich-book 호출 1건
insert into public.books (isbn, title, owner_id, holder_id, status, created_by)
values ('9788982819278', '고래', '00000000-0000-0000-0000-0000000000e1',
        '00000000-0000-0000-0000-0000000000e1', 'AT_HOME', '00000000-0000-0000-0000-0000000000e1');
select is(pg_temp.newq(), 1, 'INSERT(ISBN 있음) → 큐 1건');
select is((select url from net.http_request_queue where id > (select m from qm)),
          'http://x.test/functions/v1/enrich-book', 'url 끝이 /enrich-book');
select is((select (convert_from(body, 'utf8')::jsonb->>'bookId')::bigint from net.http_request_queue where id > (select m from qm)),
          (select id from public.books where isbn = '9788982819278'), 'body 에 bookId');
select is((select headers->>'x-outbox-secret' from net.http_request_queue where id > (select m from qm)),
          'test-outbox-secret', '헤더 x-outbox-secret');
select is((select timeout_milliseconds from net.http_request_queue where id > (select m from qm)),
          20000, '호출 시간 제한 20초');

-- 5. ISBN null INSERT → 0건
select pg_temp.mark();
insert into public.books (isbn, title, owner_id, holder_id, status, created_by)
values (null, '직접입력', '00000000-0000-0000-0000-0000000000e1',
        '00000000-0000-0000-0000-0000000000e1', 'AT_HOME', '00000000-0000-0000-0000-0000000000e1');
select is(pg_temp.newq(), 0, 'INSERT(ISBN null) → 0건');

-- 6. UPDATE isbn null→값 → 1건
update public.books set isbn = '9791194413394' where title = '직접입력';
select is(pg_temp.newq(), 1, 'UPDATE isbn null→값 → 1건');

-- 7. UPDATE title만 → 0건
select pg_temp.mark();
update public.books set title = '직접입력 2' where isbn = '9791194413394';
select is(pg_temp.newq(), 0, 'UPDATE title만 → 0건');

-- 8. ARCHIVED 책에 isbn 채움 → 0건
insert into public.books (isbn, title, owner_id, holder_id, status, created_by)
values (null, '숨김책', '00000000-0000-0000-0000-0000000000e1',
        '00000000-0000-0000-0000-0000000000e1', 'ARCHIVED', '00000000-0000-0000-0000-0000000000e1');
select pg_temp.mark();
update public.books set isbn = '9780000000002' where title = '숨김책';
select is(pg_temp.newq(), 0, 'ARCHIVED 책 UPDATE isbn → 0건');

-- 9. vault url 이 /send-push 로 안 끝나면 0건
delete from vault.secrets where name = 'outbox_function_url';
select vault.create_secret('http://x.test/functions/v1/other', 'outbox_function_url');
select pg_temp.mark();
insert into public.books (isbn, title, owner_id, holder_id, status, created_by)
values ('9780000000019', '주소다름', '00000000-0000-0000-0000-0000000000e1',
        '00000000-0000-0000-0000-0000000000e1', 'AT_HOME', '00000000-0000-0000-0000-0000000000e1');
select is(pg_temp.newq(), 0, 'url 이 /send-push 로 안 끝나면 0건 (INSERT 는 성공)');
delete from vault.secrets where name = 'outbox_function_url';
select vault.create_secret('http://x.test/functions/v1/send-push', 'outbox_function_url');

-- 10~14. claim
create temp table c1 as select id from public.books where isbn = '9788982819278';
select is(public.claim_book_enrichment((select id from c1)), '9788982819278', 'claim 첫 호출: ISBN 반환');
select is((select enrich_attempts::int from public.books where id = (select id from c1)), 1, 'attempts 1');
select is(public.claim_book_enrichment((select id from c1)), null, '바로 다시 → null');
update public.books set enrich_tried_at = now() - interval '1 minute' where id = (select id from c1);
select is(public.claim_book_enrichment((select id from c1)), '9788982819278', 'tried_at 1분 전 → 다시 잡힘');
update public.books set enrich_attempts = 30, enrich_tried_at = null where id = (select id from c1);
select is(public.claim_book_enrichment((select id from c1)), null, 'attempts 30 → null');
update public.books set enrich_attempts = 0, enriched_at = now() where id = (select id from c1);
select is(public.claim_book_enrichment((select id from c1)), null, 'enriched_at 있음 → null');
update public.books set enriched_at = null where id = (select id from c1);

-- 15~21. save: 정상 (kdc 813.7, 쪽수 320, 키워드 3개)
select public.save_book_enrichment((select id from c1), '813.7', 320,
  '[{"word":"소설","weight":9.5},{"word":"고래","weight":8},{"word":"가족","weight":3}]'::jsonb,
  '{"nl":{"KDC":"813.7"}}'::jsonb, 'library');
select is((select kdc_code from public.books where id = (select id from c1)), '813.7', 'save: kdc_code');
select is((select page_count from public.books where id = (select id from c1)), 320, 'save: page_count');
select ok((select enriched_at is not null and enrich_last_error is null and metadata_source = 'library'
             and metadata_raw->'nl'->>'KDC' = '813.7' from public.books where id = (select id from c1)),
          'save: enriched_at·source·raw');
select is((select count(*)::int from public.book_genres g join public.kdc_classes k on k.code = g.code
            where g.book_id = (select id from c1) and g.depth = 1 and g.code = '8'
              and g.name_ko = k.name_ko and g.name_en = k.name_en), 1, 'depth1 류 "8" + 이름표와 같은 이름');
select is((select count(*)::int from public.book_genres g join public.kdc_classes k on k.code = g.code
            where g.book_id = (select id from c1) and g.depth = 2 and g.code = '81'
              and g.name_ko = k.name_ko and g.name_en = k.name_en), 1, 'depth2 강 "81" + 이름표와 같은 이름');
select is((select count(*)::int from public.book_keywords where book_id = (select id from c1) and source = 'library'),
          3, 'library 키워드 3행');
-- 재저장: weight 갱신
select public.save_book_enrichment((select id from c1), '813.7', 320,
  '[{"word":"소설","weight":1}]'::jsonb, '{}'::jsonb, 'library');
select is((select weight from public.book_keywords where book_id = (select id from c1) and keyword = '소설'),
          1::real, '재저장: weight 갱신');

-- 22~23. save: kdc 없이 쪽수만
create temp table c2 as select id from public.books where title = '직접입력 2';
select public.save_book_enrichment((select id from c2), null, 420, '[]'::jsonb, '{}'::jsonb, 'nl');
select is((select page_count from public.books where id = (select id from c2)), 420, 'kdc 없이 쪽수만: page_count 420');
select is((select enriched_at from public.books where id = (select id from c2)), null, 'kdc 없으면 enriched_at null');

-- 24~26. 기존 값은 덮어쓰지 않음, 제목·표지 불변
create temp table c3 as select id from public.books where title = '주소다름';
update public.books set kdc_code = '911', page_count = 100, cover_url = 'https://example.com/c.jpg'
 where id = (select id from c3);
select public.save_book_enrichment((select id from c3), '813.7', 320, '[]'::jsonb, '{}'::jsonb, 'library');
select is((select kdc_code || '|' || page_count from public.books where id = (select id from c3)), '911|100',
          '기존 kdc·쪽수는 그대로');
select is((select title || '|' || cover_url from public.books where id = (select id from c3)),
          '주소다름|https://example.com/c.jpg', '제목·표지 안 바뀜');
select ok((select enriched_at is not null from public.books where id = (select id from c3)), '기존 kdc 있으면 완료 처리');

-- 27. member 키워드 보존
insert into public.book_keywords (book_id, keyword, source, added_by)
values ((select id from c2), '내태그', 'member', '00000000-0000-0000-0000-0000000000e2');
select public.save_book_enrichment((select id from c2), '813.7', null,
  '[{"word":"소설","weight":2}]'::jsonb, '{}'::jsonb, 'library');
select is((select count(*)::int from public.book_keywords where book_id = (select id from c2) and source = 'member'),
          1, 'member 키워드 행 남음');

-- 28. 한 자리 kdc → depth 1 만
create temp table c4 as select id from public.books where title = '숨김책';
select public.save_book_enrichment((select id from c4), '8', null, '[]'::jsonb, '{}'::jsonb, 'nl');
select is((select string_agg(depth::text || ':' || code, ',' order by depth) from public.book_genres
            where book_id = (select id from c4)), '1:8', '한 자리 kdc: depth 1 만');

-- 29. fail
select public.fail_book_enrichment((select id from c4), repeat('x', 300));
select is((select length(enrich_last_error) from public.books where id = (select id from c4)), 200, 'fail: 200자로 자름');

-- 30~32. retry: 대상 2권, 비대상 5권
delete from public.books;
insert into public.books (isbn, title, owner_id, holder_id, status, created_by, enrich_attempts, enrich_tried_at, enriched_at)
select v.isbn, v.t, '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e1',
       v.st::public.book_status, '00000000-0000-0000-0000-0000000000e1', v.att, v.tried, v.enr
from (values
  ('9780000000101', '대상A', 'AT_HOME', 0::smallint, null::timestamptz, null::timestamptz),
  ('9780000000102', '대상B', 'AT_HOME', 3::smallint, now() - interval '21 hours', null),
  ('9780000000103', '비대상 최근', 'AT_HOME', 1::smallint, now() - interval '1 hour', null),
  ('9780000000104', '비대상 30회', 'AT_HOME', 30::smallint, null, null),
  ('9780000000105', '비대상 완료', 'AT_HOME', 0::smallint, null, now()),
  ('9780000000106', '비대상 숨김', 'ARCHIVED', 0::smallint, null, null),
  (null, '비대상 ISBN 없음', 'AT_HOME', 0::smallint, null, null)
) as v(isbn, t, st, att, tried, enr);
select pg_temp.mark();
select is(public.retry_book_enrichment(), 2, 'retry: 대상 2권 반환');
select is(pg_temp.newq(), 2, 'retry: 큐 2건');
select is((select count(*)::int from net.http_request_queue
            where id > (select m from qm) and url = 'http://x.test/functions/v1/enrich-book'), 2, 'retry: 모두 enrich-book');

-- 33~37. 권한: authenticated 거부
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}';
select throws_ok($$select public.claim_book_enrichment(1)$$, '42501', null, 'authenticated 는 claim 불가');
select throws_ok($$select public.save_book_enrichment(1, '8', 1, '[]', '{}', 'nl')$$, '42501', null, 'authenticated 는 save 불가');
select throws_ok($$select public.fail_book_enrichment(1, 'x')$$, '42501', null, 'authenticated 는 fail 불가');
select throws_ok($$select public.retry_book_enrichment()$$, '42501', null, 'authenticated 는 retry 불가');
select throws_ok($$select public._dispatch_enrich(1)$$, '42501', null, 'authenticated 는 _dispatch_enrich 불가');
reset role;

-- 38. service_role 은 가능
set local role service_role;
select lives_ok($$select public.claim_book_enrichment(999999)$$, 'service_role 은 claim 실행 가능');
reset role;

-- 39~41. 크론, 칼럼 기본값
select is((select schedule from cron.job where jobname = 'book-enrich-retry'), '30 3 * * *',
          'cron.job 에 book-enrich-retry (매일 03:30 UTC)');
select is((select count(*)::int from public.books where enrich_attempts = 0 and enrich_last_error is null), 4,
          '새 칼럼 기본값: attempts 0, last_error null');
select col_not_null('public', 'books', 'enrich_attempts', 'enrich_attempts not null');

select * from finish();
rollback;
