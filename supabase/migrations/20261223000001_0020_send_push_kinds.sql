-- [보냈어요] 알림 종류. enum 값 추가는 쓰는 마이그레이션(0021)과 다른 트랜잭션이어야 한다 (0018과 같은 방식).
alter type public.push_kind add value if not exists 'book_sent';
alter type public.push_kind add value if not exists 'book_sent_many';
