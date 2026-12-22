-- 1단계-3a: 주인이 책 정보(제목·저자·출판사·표지)를 고친다 (설계 5.7).
-- TS validateBookInfo(apps/web/src/domain/bookInfo.ts)와 같은 규칙, 같은 표(book-info-cases.json)로 양쪽을 검사한다.
-- 순서: 책 잠금 → active → 책 존재 → ARCHIVED → 주인 → 값 검증 → UPDATE → EDIT 이벤트.
-- payload: _payload(바뀌기 전 행) || {"changes": {칸: {"before", "after"}}} (2단계 되돌리기용).
-- 바뀐 칸이 없으면 UPDATE·이벤트 없이 끝난다. isbn·kdc_code는 고치지 않는다.
create function public.update_book_info(
  p_book_id bigint, p_title text, p_author text, p_publisher text, p_cover_url text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor     uuid := public._require_active();
  v_book      public.books := public._lock_book(p_book_id);
  v_title     text := public._trim_ws(coalesce(p_title, ''));
  v_author    text := nullif(public._trim_ws(coalesce(p_author, '')), '');
  v_publisher text := nullif(public._trim_ws(coalesce(p_publisher, '')), '');
  v_cover     text := nullif(public._trim_ws(coalesce(p_cover_url, '')), '');
  v_changes   jsonb := '{}'::jsonb;
begin
  if v_book.status = 'ARCHIVED' then
    raise exception using errcode = 'P0001', message = 'error.archived';
  end if;
  if v_actor <> v_book.owner_id then
    raise exception using errcode = 'P0001', message = 'error.notOwner';
  end if;
  if char_length(v_title) not between 1 and 200
     or (v_author is not null and char_length(v_author) > 100)
     or (v_publisher is not null and char_length(v_publisher) > 100)
     or (v_cover is not null and (v_cover not like 'https://%' or char_length(v_cover) > 500)) then
    raise exception using errcode = 'P0001', message = 'error.badBookInfo';
  end if;

  if v_title is distinct from v_book.title then
    v_changes := v_changes || jsonb_build_object('title', jsonb_build_object('before', v_book.title, 'after', v_title));
  end if;
  if v_author is distinct from v_book.author then
    v_changes := v_changes || jsonb_build_object('author', jsonb_build_object('before', v_book.author, 'after', v_author));
  end if;
  if v_publisher is distinct from v_book.publisher then
    v_changes := v_changes || jsonb_build_object('publisher', jsonb_build_object('before', v_book.publisher, 'after', v_publisher));
  end if;
  if v_cover is distinct from v_book.cover_url then
    v_changes := v_changes || jsonb_build_object('cover_url', jsonb_build_object('before', v_book.cover_url, 'after', v_cover));
  end if;
  if v_changes = '{}'::jsonb then
    return;
  end if;

  update public.books
  set title = v_title, author = v_author, publisher = v_publisher, cover_url = v_cover, updated_at = now()
  where id = p_book_id;
  perform public._log_event(p_book_id, 'EDIT', v_book.holder_id, v_book.pass_to_id,
    public._payload(v_book) || jsonb_build_object('changes', v_changes));
end $$;

revoke execute on function public.update_book_info(bigint, text, text, text, text) from public, anon, service_role;
grant execute on function public.update_book_info(bigint, text, text, text, text) to authenticated;
