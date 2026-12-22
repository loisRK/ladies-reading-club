-- 확정 규칙(CLAUDE.md 보안·개인정보, 2026-12-18): 나에게 책을 보내야 하는 사람(보유자)만 내 배송 정보를 본다.
create policy member_shipping_select_sender on public.member_shipping
  for select to authenticated
  using (
    public.is_active_member()
    and exists (
      select 1 from public.books b
      where b.holder_id = auth.uid()
        and b.pass_to_id = member_shipping.member_id
        and b.status in ('READY_TO_PASS', 'IN_TRANSIT', 'RETURNING')
    )
  );
