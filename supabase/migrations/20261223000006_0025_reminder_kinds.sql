-- 리마인드 알림 종류. enum 값 추가는 쓰는 마이그레이션(0026)과 다른 트랜잭션이어야 한다 (0018·0020과 같은 방식).
alter type public.push_kind add value if not exists 'remind_send';
alter type public.push_kind add value if not exists 'remind_return';
alter type public.push_kind add value if not exists 'remind_reading';
alter type public.push_kind add value if not exists 'remind_receive';
