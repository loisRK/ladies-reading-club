-- 0024: 책 정보 자동 수집 (설계 docs/superpowers/specs/2026-12-23-book-enrich-design.md 5.1~5.5, 9)
-- books 에 ISBN 이 생기면 Edge Function enrich-book 을 부르고(트리거),
-- 함수가 claim/save/fail 로 결과를 적고, pg_cron 이 하루 한 번 못 채운 책을 다시 부른다.
-- 함수 주소는 새 Vault 항목 없이 outbox_function_url 의 '/send-push' 를 '/enrich-book' 으로 바꿔 쓴다
-- (Vault 값 자체는 안 바꿈). 바꾼 결과가 '/enrich-book' 으로 안 끝나면 설정 없음과 같이 조용히 건너뜀.

alter table public.books
  add column enrich_attempts   smallint not null default 0,  -- 시도 횟수 (30회 상한)
  add column enrich_tried_at   timestamptz,                  -- 마지막 시도
  add column enrich_last_error text;                         -- 상태 코드 정도만 (개인정보 없음)

-- 내부 전용: 책 하나를 enrich-book 으로 보낸다 (비동기, 커밋 뒤에 나감). body 에는 bookId 만.
create function public._dispatch_enrich(p_book_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url    text;
  v_secret text;
  v_auth   text;
begin
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'outbox_function_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'outbox_secret';
  select decrypted_secret into v_auth   from vault.decrypted_secrets where name = 'outbox_auth';
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' or coalesce(v_auth, '') = '' then
    return;
  end if;
  v_url := regexp_replace(v_url, '/send-push$', '/enrich-book');
  if v_url !~ '/enrich-book$' then
    return;
  end if;
  perform net.http_post(
    url     := v_url,
    body    := jsonb_build_object('bookId', p_book_id),
    headers := jsonb_build_object(
                 'Content-Type',    'application/json',
                 'Authorization',   'Bearer ' || v_auth,
                 'x-outbox-secret', v_secret),
    timeout_milliseconds := 20000
  );
end $$;
revoke execute on function public._dispatch_enrich(bigint) from public, anon, authenticated;

-- ISBN 이 생기는 순간(INSERT 또는 null→값 UPDATE)만. 실패해도 원래 트랜잭션(등록)은 깨지 않고 경고만.
create function public._books_enrich_dispatch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if new.isbn is not null and new.status <> 'ARCHIVED' and new.enriched_at is null
       and (TG_OP = 'INSERT' or old.isbn is null) then
      perform public._dispatch_enrich(new.id);
    end if;
  exception when others then
    raise warning 'book enrich dispatch failed for id % (%)', new.id, sqlstate;
  end;
  return null;
end $$;
revoke execute on function public._books_enrich_dispatch() from public, anon, authenticated;

create trigger books_enrich_dispatch
  after insert or update of isbn on public.books
  for each row execute function public._books_enrich_dispatch();

-- enrich-book(service_role)이 책을 잡는다. 조건부 UPDATE 한 번이라 동시 호출돼도 한 번만 잡힌다.
-- 잡은 지 30초 안이면 다시 안 잡는다. 못 잡으면 null, 잡으면 ISBN.
create function public.claim_book_enrichment(p_book_id bigint) returns text
language sql security definer set search_path = '' as $$
  update public.books
     set enrich_attempts = enrich_attempts + 1,
         enrich_tried_at = now()
   where id = p_book_id
     and isbn is not null
     and enriched_at is null
     and status <> 'ARCHIVED'
     and enrich_attempts < 30
     and (enrich_tried_at is null or enrich_tried_at < now() - interval '30 seconds')
  returning isbn;
$$;

-- 결과 저장. 채우기만 하고 덮어쓰지 않음 (kdc_code·page_count). 제목·저자·표지 등은 안 건드림.
-- p_keywords = [{"word": text, "weight": number}]. events 에는 안 남김.
create function public.save_book_enrichment(
  p_book_id bigint, p_kdc text, p_page_count int, p_keywords jsonb, p_raw jsonb, p_source text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_kdc text;
begin
  update public.books
     set kdc_code        = coalesce(kdc_code, p_kdc),
         page_count      = coalesce(page_count, p_page_count),
         metadata_raw    = p_raw,
         metadata_source = coalesce(p_source, metadata_source),
         enrich_last_error = null,
         enriched_at     = case when coalesce(kdc_code, p_kdc) is not null
                                then coalesce(enriched_at, now()) end
   where id = p_book_id
  returning kdc_code into v_kdc;

  if v_kdc is not null then
    -- depth 1(류: 첫 글자), depth 2(강: 앞 두 글자, 세 자리 이상일 때만). 이름표에 없으면 건너뜀.
    insert into public.book_genres (book_id, depth, code, name_ko, name_en)
    select p_book_id, d.depth, k.code, k.name_ko, k.name_en
      from (values (1, left(v_kdc, 1)),
                   (2, case when length(regexp_replace(v_kdc, '\..*$', '')) >= 3 then left(v_kdc, 2) end)
           ) as d(depth, code)
      join public.kdc_classes k on k.code = d.code
    on conflict (book_id, depth) do update
      set code = excluded.code, name_ko = excluded.name_ko, name_en = excluded.name_en;
  end if;

  insert into public.book_keywords (book_id, keyword, source, weight)
  select p_book_id, kw->>'word', 'library', coalesce((kw->>'weight')::real, 1)
    from jsonb_array_elements(coalesce(p_keywords, '[]'::jsonb)) as kw
   where coalesce(kw->>'word', '') <> ''
  on conflict (book_id, keyword, source) do update set weight = excluded.weight;
end $$;

create function public.fail_book_enrichment(p_book_id bigint, p_error text) returns void
language sql security definer set search_path = '' as $$
  update public.books set enrich_last_error = left(p_error, 200) where id = p_book_id;
$$;

-- 재시도: ISBN 있음·미완료·ARCHIVED 아님·30회 미만·마지막 시도 20시간 이상 전. 보낸 건수 반환.
create function public.retry_book_enrichment() returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_n  int := 0;
begin
  for v_id in
    select id from public.books
     where isbn is not null
       and enriched_at is null
       and status <> 'ARCHIVED'
       and enrich_attempts < 30
       and (enrich_tried_at is null or enrich_tried_at < now() - interval '20 hours')
     order by id
  loop
    begin
      perform public._dispatch_enrich(v_id);
      v_n := v_n + 1;
    exception when others then
      raise warning 'book enrich retry failed for id % (%)', v_id, sqlstate;
    end;
  end loop;
  return v_n;
end $$;

revoke execute on function public.claim_book_enrichment(bigint),
  public.save_book_enrichment(bigint, text, int, jsonb, jsonb, text),
  public.fail_book_enrichment(bigint, text),
  public.retry_book_enrichment() from public, anon, authenticated;
grant execute on function public.claim_book_enrichment(bigint),
  public.save_book_enrichment(bigint, text, int, jsonb, jsonb, text),
  public.fail_book_enrichment(bigint, text),
  public.retry_book_enrichment() to service_role;

select cron.schedule('book-enrich-retry', '30 3 * * *', 'select public.retry_book_enrichment()');
