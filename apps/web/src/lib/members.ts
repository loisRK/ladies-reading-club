import type { ShippingInput } from '../domain/shipping'
import { currentUserId } from './auth'
import type { Database } from './database.types'
import { RpcError, callRpc, client, guard, toRpcError } from './rpc'

export { RpcError, type RpcErrorKey } from './rpc'

type MemberRow = Database['public']['Tables']['members']['Row']

export type Me = {
  id: string
  displayName: string
  role: MemberRow['role']
  status: MemberRow['status']
  onboardedAt: string | null
  pushTestedAt: string | null
}

/** 저장된 배송 정보 (member_shipping 한 줄). */
export type Shipping = {
  recipientName: string
  phone: string
  address: string
  addressDetail: string | null
}

export type MemberOverview = {
  id: string
  displayName: string
  status: MemberRow['status']
  createdAt: string
  onboardedAt: string | null
  installedAt: string | null
  hasPush: boolean
  pushTestedAt: string | null
}

export function fetchMe(): Promise<Me | null> {
  return guard(async () => {
    const id = await currentUserId()
    if (!id) return null
    const { data, error } = await client()
      .from('members')
      .select('id, display_name, role, status, onboarded_at, push_tested_at')
      .eq('id', id)
      .maybeSingle()
    if (error) throw toRpcError(error)
    if (!data) return null
    return {
      id: data.id,
      displayName: data.display_name,
      role: data.role,
      status: data.status,
      onboardedAt: data.onboarded_at,
      pushTestedAt: data.push_tested_at,
    }
  })
}

export function updateDisplayName(name: string): Promise<void> {
  return guard(async () => {
    const id = await currentUserId()
    if (!id) throw new RpcError('error.unknown')
    const { error } = await client().from('members').update({ display_name: name }).eq('id', id)
    if (error) throw toRpcError(error)
  })
}

export function finishOnboarding(): Promise<void> {
  return guard(async () => {
    await callRpc('finish_onboarding')
  })
}

export function fetchMyShipping(): Promise<Shipping | null> {
  return guard(async () => {
    const id = await currentUserId()
    if (!id) return null
    const { data, error } = await client()
      .from('member_shipping')
      .select('recipient_name, phone, address, address_detail')
      .eq('member_id', id)
      .maybeSingle()
    if (error) throw toRpcError(error)
    if (!data) return null
    return {
      recipientName: data.recipient_name,
      phone: data.phone,
      address: data.address,
      addressDetail: data.address_detail,
    }
  })
}

/** 보낼 책의 받는 사람 배송 정보. 볼 수 있는 행만 돌아온다(RLS). */
export function fetchShippingOf(memberIds: string[]): Promise<Map<string, Shipping>> {
  return guard(async () => {
    const out = new Map<string, Shipping>()
    if (memberIds.length === 0) return out
    const { data, error } = await client()
      .from('member_shipping')
      .select('member_id, recipient_name, phone, address, address_detail')
      .in('member_id', memberIds)
    if (error) throw toRpcError(error)
    for (const r of data ?? []) {
      out.set(r.member_id, {
        recipientName: r.recipient_name,
        phone: r.phone,
        address: r.address,
        addressDetail: r.address_detail,
      })
    }
    return out
  })
}

export function saveShipping(i: ShippingInput): Promise<void> {
  return guard(async () => {
    await callRpc('save_shipping', {
      p_recipient_name: i.recipientName,
      p_phone: i.phone,
      p_address: i.address,
      p_address_detail: i.addressDetail,
    })
  })
}

export function clearShipping(): Promise<void> {
  return guard(async () => {
    await callRpc('clear_shipping')
  })
}

export function approveMember(id: string): Promise<void> {
  return guard(async () => {
    await callRpc('approve_member', { p_member_id: id })
  })
}

type OverviewRow = {
  id: string
  display_name: string
  status: MemberRow['status']
  created_at: string
  onboarded_at: string | null
  installed_at: string | null
  has_push: boolean
  push_tested_at: string | null
}

export function fetchMemberOverview(): Promise<MemberOverview[]> {
  return guard(async () => {
    // gen types 는 날짜 열을 non-null 로 적지만 SQL 에서는 null 이 올 수 있다.
    const rows = (await callRpc('admin_member_overview')) as unknown as OverviewRow[]
    return rows.map((r) => ({
      id: r.id,
      displayName: r.display_name,
      status: r.status,
      createdAt: r.created_at,
      onboardedAt: r.onboarded_at,
      installedAt: r.installed_at,
      hasPush: r.has_push,
      pushTestedAt: r.push_tested_at,
    }))
  })
}
