-- 1단계-1: 현황 뷰 member_book_status와 읽기 시작일 함수 (기획안 8장 + 설계 6.1)

-- 멤버 × 책 관계 한 줄씩. security_invoker라 RLS가 그대로 적용된다 (pending은 책을 못 보므로 0행).
create view public.member_book_status with (security_invoker = true) as
select
  b.id as book_id,
  m.id as member_id,
  case
    when b.holder_id = m.id and b.status = 'READING'                      then 'READING'
    when b.holder_id = m.id and b.status in ('READY_TO_PASS','RETURNING') then 'TO_SEND'
    when b.holder_id = m.id and b.status = 'IN_TRANSIT'                   then 'SENT'
    when b.holder_id = m.id and b.status = 'HOLDING'                      then 'HOLDING'
    when b.holder_id = m.id and b.status = 'AT_HOME'                      then 'SHELVED'
    when b.pass_to_id = m.id                                              then 'TO_RECEIVE'
    when r.member_id is not null and r.via = 'SEPARATE'                   then 'READ_SEPARATELY'
    when r.member_id is not null                                          then 'READ'
    when q.member_id is not null                                          then 'WAITING'
    else 'NONE'
  end as relation,
  b.owner_id = m.id as is_owner,
  r.member_id is not null as is_read,   -- TO_SEND 등이 우선이라 relation만으로는 읽은 여부를 알 수 없음
  q.queue_position::int as queue_position,  -- WAITING일 때 순번 (pass_to는 뺀 순번)
  r.finished_at
from public.books b
cross join public.members m
left join public.reads r on r.book_id = b.id and r.member_id = m.id
left join (
  select rq.book_id, rq.member_id,
         row_number() over (partition by rq.book_id order by rq.priority, rq.requested_at, rq.member_id) as queue_position
  from public.requests rq
  join public.books bk on bk.id = rq.book_id
  where rq.member_id is distinct from bk.pass_to_id
) q on q.book_id = b.id and q.member_id = m.id
where m.status = 'active' and b.status <> 'ARCHIVED';

revoke all on public.member_book_status from public, anon, authenticated, service_role;
grant select on public.member_book_status to authenticated;

-- 그 사람이 이 책을 읽기 시작한 시각. 마지막 RECEIVE(to=본인), T8b REQUEST(주인이 직접 읽기 시작),
-- REGISTER(READ_NOW, 주인) 중 가장 늦은 것. 없거나 따로 읽은(SEPARATE) 경우 null.
create function public.read_started_at(p_book_id bigint, p_member_id uuid) returns timestamptz
language sql stable set search_path = '' as $$
  select case
    when exists (select 1 from public.reads
                 where book_id = p_book_id and member_id = p_member_id and via = 'SEPARATE') then null
    else (
      select max(e.created_at) from public.events e
      where e.book_id = p_book_id and (
        (e.type = 'RECEIVE' and e.to_id = p_member_id)
        -- T8b만 actor = from(보유자) = to(받을 사람)이 모두 본인: 일반 신청은 from이 다른 보유자이거나 to가 null
        or (e.type = 'REQUEST' and e.actor_id = p_member_id and e.from_id = p_member_id and e.to_id = p_member_id)
        or (e.type = 'REGISTER' and e.to_id = p_member_id and e.payload->>'mode' = 'READ_NOW')  -- to_id = 주인 (대신 등록해도 주인 기준)
      )
    )
  end
$$;

revoke all on function public.read_started_at(bigint, uuid) from public, anon, authenticated, service_role;
grant execute on function public.read_started_at(bigint, uuid) to authenticated;
