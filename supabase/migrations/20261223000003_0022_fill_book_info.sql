-- 직접 입력한 책에 검색 결과(ISBN·출판사·표지)를 채운다 (2026-12-23 Lois 승인).
-- 주인만, ISBN 없는 책만. 제목·저자는 주인이 적은 그대로 둔다. 결과에 없는 칸은 원래 값을 지우지 않는다.
-- 순서: active → 책 잠금 → ARCHIVED → 주인 → ISBN 있음 → 값 검증 → UPDATE → EDIT 이벤트 (update_book_info와 같은 payload 모양).
create function public.fill_book_info(
  p_book_id bigint, p_isbn text, p_publisher text, p_cover_url text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor     uuid := public._require_active();
  v_book      public.books := public._lock_book(p_book_id);
  v_isbn      text := nullif(public._trim_ws(coalesce(p_isbn, '')), '');
  v_publisher text := coalesce(nullif(public._trim_ws(coalesce(p_publisher, '')), ''), v_book.publisher);
  v_cover     text := coalesce(nullif(public._trim_ws(coalesce(p_cover_url, '')), ''), v_book.cover_url);
  v_changes   jsonb;
begin
  if v_book.status = 'ARCHIVED' then
    raise exception using errcode = 'P0001', message = 'error.archived';
  end if;
  if v_actor <> v_book.owner_id then
    raise exception using errcode = 'P0001', message = 'error.notOwner';
  end if;
  if v_book.isbn is not null then
    raise exception using errcode = 'P0001', message = 'error.hasIsbn';
  end if;
  if v_isbn is null or v_isbn !~ '^[0-9]{13}$'
     or (v_publisher is not null and char_length(v_publisher) > 100)
     or (v_cover is not null and (v_cover not like 'https://%' or char_length(v_cover) > 500)) then
    raise exception using errcode = 'P0001', message = 'error.badBookInfo';
  end if;

  v_changes := jsonb_build_object('isbn', jsonb_build_object('before', null, 'after', v_isbn));
  if v_publisher is distinct from v_book.publisher then
    v_changes := v_changes || jsonb_build_object('publisher', jsonb_build_object('before', v_book.publisher, 'after', v_publisher));
  end if;
  if v_cover is distinct from v_book.cover_url then
    v_changes := v_changes || jsonb_build_object('cover_url', jsonb_build_object('before', v_book.cover_url, 'after', v_cover));
  end if;

  update public.books
  set isbn = v_isbn, publisher = v_publisher, cover_url = v_cover, updated_at = now()
  where id = p_book_id;
  perform public._log_event(p_book_id, 'EDIT', v_book.holder_id, v_book.pass_to_id,
    public._payload(v_book) || jsonb_build_object('changes', v_changes));
end $$;

revoke execute on function public.fill_book_info(bigint, text, text, text) from public, anon, service_role;
grant execute on function public.fill_book_info(bigint, text, text, text) to authenticated;
