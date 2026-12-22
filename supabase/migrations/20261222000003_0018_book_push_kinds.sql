-- 1단계-3c-2: 책 알림 종류 7개 + 받을 책 수 함수
-- (enum 값은 같은 트랜잭션에서 쓸 수 없어서, 이 값을 쓰는 트리거는 다음 마이그레이션에서 만든다)
alter type public.push_kind add value if not exists 'book_coming';
alter type public.push_kind add value if not exists 'book_requested';
alter type public.push_kind add value if not exists 'book_received';
alter type public.push_kind add value if not exists 'book_receiver_changed';
alter type public.push_kind add value if not exists 'book_request_canceled';
alter type public.push_kind add value if not exists 'book_reclaim';
alter type public.push_kind add value if not exists 'book_registered';

-- 받을 책 수: 앱 아이콘 배지용. 웹 domain/home.ts incomingCount와 같은 정의 (같은 사례 표로 검사)
create function public.incoming_count(p_member uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.books
  where pass_to_id = p_member and status in ('READY_TO_PASS', 'IN_TRANSIT', 'RETURNING')
$$;
revoke execute on function public.incoming_count(uuid) from public, anon, authenticated;
grant execute on function public.incoming_count(uuid) to service_role;
