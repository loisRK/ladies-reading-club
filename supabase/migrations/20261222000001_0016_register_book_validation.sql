-- 1단계-3b: register_book도 책 정보 값 규칙으로 검사하고, 다듬은 값을 저장한다 (설계 5.6).
-- TS validateRegisterInfo(apps/web/src/domain/bookInfo.ts)와 같은 규칙, 같은 표(book-info-cases.json)로 양쪽을 검사한다.
-- 순서: active → mode·제목(공백 제거 후) → 주인 active → 값 규칙 → INSERT·reads·REGISTER (기존과 같음).
-- 제목·mode 오류는 기존대로 error.badState, 값 규칙 위반은 error.badBookInfo.
create or replace function public.register_book(
  p_isbn text, p_title text, p_author text, p_publisher text, p_cover_url text,
  p_owner_id uuid, p_mode public.register_mode
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_actor     uuid := public._require_active();
  v_book_id   bigint;
  v_isbn      text := nullif(public._trim_ws(coalesce(p_isbn, '')), '');
  v_title     text := public._trim_ws(coalesce(p_title, ''));
  v_author    text := nullif(public._trim_ws(coalesce(p_author, '')), '');
  v_publisher text := nullif(public._trim_ws(coalesce(p_publisher, '')), '');
  v_cover     text := nullif(public._trim_ws(coalesce(p_cover_url, '')), '');
begin
  -- 입력 검사: 등록 방식과 제목(빈칸 제외)은 꼭 있어야 한다
  if p_mode is null or v_title = '' then
    raise exception using errcode = 'P0001', message = 'error.badState';
  end if;
  if p_owner_id is null or not exists (
    select 1 from public.members where id = p_owner_id and status = 'active'
  ) then
    raise exception using errcode = 'P0001', message = 'error.ownerNotActive';
  end if;
  if char_length(v_title) > 200
     or (v_author is not null and char_length(v_author) > 100)
     or (v_publisher is not null and char_length(v_publisher) > 100)
     or (v_cover is not null and (v_cover not like 'https://%' or char_length(v_cover) > 500))
     or (v_isbn is not null and v_isbn !~ '^[0-9]{13}$') then
    raise exception using errcode = 'P0001', message = 'error.badBookInfo';
  end if;

  insert into public.books (isbn, title, author, publisher, cover_url, owner_id, holder_id, status, created_by)
  values (v_isbn, v_title, v_author, v_publisher, v_cover, p_owner_id, p_owner_id,
          case when p_mode = 'READ_NOW' then 'READING' else 'AT_HOME' end::public.book_status,
          v_actor)
  returning id into v_book_id;

  if p_mode = 'ALREADY_READ' then
    insert into public.reads (book_id, member_id, via) values (v_book_id, p_owner_id, 'CIRCULATION');
  end if;

  perform public._log_event(v_book_id, 'REGISTER', null, p_owner_id,
    jsonb_build_object('book', null, 'removed_requests', '[]'::jsonb, 'mode', p_mode));
  return v_book_id;
end $$;

revoke execute on function public.register_book(text, text, text, text, text, uuid, public.register_mode) from public, anon, service_role;
grant execute on function public.register_book(text, text, text, text, text, uuid, public.register_mode) to authenticated;
