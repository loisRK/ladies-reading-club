import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const rpc = vi.fn()
  const maybeSingle = vi.fn()
  const eq = vi.fn(() => ({ maybeSingle, then: undefined }))
  const inFn = vi.fn()
  const select = vi.fn(() => ({ eq, maybeSingle, in: inFn }))
  const updateEq = vi.fn()
  const update = vi.fn(() => ({ eq: updateEq }))
  const from = vi.fn(() => ({ select, update }))
  const getSession = vi.fn()
  type Client = {
    rpc: typeof rpc
    from: typeof from
    auth: { getSession: typeof getSession }
  }
  const make = (): Client => ({ rpc, from, auth: { getSession } })
  return { rpc, inFn, maybeSingle, eq, select, update, updateEq, from, getSession, make, client: null as Client | null }
})
vi.mock('./supabase', () => ({
  get supabase() {
    return h.client
  },
}))

const m = await import('./members')

beforeEach(() => {
  for (const f of [h.rpc, h.inFn, h.maybeSingle, h.eq, h.select, h.update, h.updateEq, h.from, h.getSession]) f.mockClear()
  h.getSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } })
  h.client = h.make()
})

const rpcErr = (message: string) => ({ data: null, error: { code: 'P0001', message } })

describe('RPC 래퍼', () => {
  it('finishOnboarding 은 finish_onboarding 을 부른다', async () => {
    h.rpc.mockResolvedValue({ data: null, error: null })
    await m.finishOnboarding()
    expect(h.rpc).toHaveBeenCalledWith('finish_onboarding')
  })

  it('approveMember 는 p_member_id 로 보낸다', async () => {
    h.rpc.mockResolvedValue({ data: null, error: null })
    await m.approveMember('m1')
    expect(h.rpc).toHaveBeenCalledWith('approve_member', { p_member_id: 'm1' })
  })

  it('saveShipping 은 입력을 p_ 인자로 바꿔 보낸다', async () => {
    h.rpc.mockResolvedValue({ data: null, error: null })
    await m.saveShipping({ recipientName: '보리', phone: '010', address: '서울', addressDetail: '101호' })
    expect(h.rpc).toHaveBeenCalledWith('save_shipping', {
      p_recipient_name: '보리',
      p_phone: '010',
      p_address: '서울',
      p_address_detail: '101호',
    })
  })

  it('clearShipping 은 clear_shipping 을 부른다', async () => {
    h.rpc.mockResolvedValue({ data: null, error: null })
    await m.clearShipping()
    expect(h.rpc).toHaveBeenCalledWith('clear_shipping')
  })

  it('P0001 메시지가 알려진 키면 RpcError.key 로 옮긴다', async () => {
    h.rpc.mockResolvedValue(rpcErr('error.notAdmin'))
    await expect(m.approveMember('m1')).rejects.toMatchObject({ name: 'RpcError', key: 'error.notAdmin' })
  })

  it('모르는 메시지는 error.unknown', async () => {
    h.rpc.mockResolvedValue(rpcErr('boom'))
    await expect(m.finishOnboarding()).rejects.toMatchObject({ key: 'error.unknown' })
  })

  it('P0001 이 아닌 오류는 메시지가 키처럼 생겨도 error.unknown', async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'error.notAdmin' } })
    await expect(m.finishOnboarding()).rejects.toMatchObject({ key: 'error.unknown' })
  })

  it('rpc 가 예외를 던져도 error.unknown', async () => {
    h.rpc.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(m.finishOnboarding()).rejects.toMatchObject({ key: 'error.unknown' })
  })

  it('supabase 가 null 이면 error.unknown', async () => {
    h.client = null
    await expect(m.finishOnboarding()).rejects.toMatchObject({ key: 'error.unknown' })
  })
})

describe('fetchMemberOverview', () => {
  it('snake_case 를 camelCase 로 바꾸고 비어 있을 수 있는 날짜는 null 로 둔다', async () => {
    h.rpc.mockResolvedValue({
      data: [
        {
          id: 'a',
          display_name: '모모',
          status: 'pending',
          created_at: '2026-12-01T00:00:00Z',
          onboarded_at: null,
          installed_at: null,
          has_push: false,
          push_tested_at: null,
        },
      ],
      error: null,
    })
    await expect(m.fetchMemberOverview()).resolves.toEqual([
      {
        id: 'a',
        displayName: '모모',
        status: 'pending',
        createdAt: '2026-12-01T00:00:00Z',
        onboardedAt: null,
        installedAt: null,
        hasPush: false,
        pushTestedAt: null,
      },
    ])
    expect(h.rpc).toHaveBeenCalledWith('admin_member_overview')
  })

  it('실패하면 RpcError', async () => {
    h.rpc.mockResolvedValue(rpcErr('error.notAdmin'))
    await expect(m.fetchMemberOverview()).rejects.toMatchObject({ key: 'error.notAdmin' })
  })
})

describe('fetchMe', () => {
  it('내 members 행을 Me 로 바꾼다', async () => {
    h.maybeSingle.mockResolvedValue({
      data: {
        id: 'u1',
        display_name: '보리',
        role: 'admin',
        status: 'active',
        onboarded_at: '2026-12-02T00:00:00Z',
        push_tested_at: null,
      },
      error: null,
    })
    await expect(m.fetchMe()).resolves.toEqual({
      id: 'u1',
      displayName: '보리',
      role: 'admin',
      status: 'active',
      onboardedAt: '2026-12-02T00:00:00Z',
      pushTestedAt: null,
    })
    expect(h.from).toHaveBeenCalledWith('members')
    expect(h.eq).toHaveBeenCalledWith('id', 'u1')
  })

  it('행이 없으면 null', async () => {
    h.maybeSingle.mockResolvedValue({ data: null, error: null })
    await expect(m.fetchMe()).resolves.toBeNull()
  })

  it('로그인 안 했으면 null (조회하지 않음)', async () => {
    h.getSession.mockResolvedValue({ data: { session: null } })
    await expect(m.fetchMe()).resolves.toBeNull()
    expect(h.from).not.toHaveBeenCalled()
  })

  it('조회 오류는 error.unknown', async () => {
    h.maybeSingle.mockResolvedValue({ data: null, error: { code: 'XX', message: 'x' } })
    await expect(m.fetchMe()).rejects.toMatchObject({ key: 'error.unknown' })
  })
})

describe('fetchMyShipping', () => {
  it('행을 Shipping 으로 바꾼다', async () => {
    h.maybeSingle.mockResolvedValue({
      data: {
        member_id: 'u1',
        recipient_name: '보리',
        phone: '010',
        address: '서울',
        address_detail: null,
        updated_at: 'x',
      },
      error: null,
    })
    await expect(m.fetchMyShipping()).resolves.toEqual({
      recipientName: '보리',
      phone: '010',
      address: '서울',
      addressDetail: null,
    })
    expect(h.from).toHaveBeenCalledWith('member_shipping')
  })

  it('없으면 null', async () => {
    h.maybeSingle.mockResolvedValue({ data: null, error: null })
    await expect(m.fetchMyShipping()).resolves.toBeNull()
  })
})

describe('fetchShippingOf', () => {
  it('member_id 별 Shipping Map 으로 돌려준다', async () => {
    h.inFn.mockResolvedValue({
      data: [
        { member_id: 'm1', recipient_name: '모모', phone: '010-1111-2222', address: '서울', address_detail: '2층' },
        { member_id: 'm2', recipient_name: '두부', phone: '010-3333-4444', address: '부산', address_detail: null },
      ],
      error: null,
    })
    const r = await m.fetchShippingOf(['m1', 'm2'])
    expect(h.from).toHaveBeenCalledWith('member_shipping')
    expect(h.select).toHaveBeenCalledWith('member_id, recipient_name, phone, address, address_detail')
    expect(h.inFn).toHaveBeenCalledWith('member_id', ['m1', 'm2'])
    expect(r.get('m1')).toEqual({ recipientName: '모모', phone: '010-1111-2222', address: '서울', addressDetail: '2층' })
    expect(r.get('m2')?.addressDetail).toBeNull()
  })

  it('빈 배열이면 조회하지 않고 빈 Map', async () => {
    const r = await m.fetchShippingOf([])
    expect(r.size).toBe(0)
    expect(h.from).not.toHaveBeenCalled()
  })

  it('조회 오류는 error.unknown', async () => {
    h.inFn.mockResolvedValue({ data: null, error: { code: 'XX', message: 'x' } })
    await expect(m.fetchShippingOf(['m1'])).rejects.toMatchObject({ key: 'error.unknown' })
  })
})

describe('updateDisplayName', () => {
  it('내 행의 display_name 을 바꾼다', async () => {
    h.updateEq.mockResolvedValue({ error: null })
    await m.updateDisplayName('보리')
    expect(h.update).toHaveBeenCalledWith({ display_name: '보리' })
    expect(h.updateEq).toHaveBeenCalledWith('id', 'u1')
  })

  it('실패하면 error.unknown', async () => {
    h.updateEq.mockResolvedValue({ error: { code: 'XX', message: 'x' } })
    await expect(m.updateDisplayName('보리')).rejects.toMatchObject({ key: 'error.unknown' })
  })
})
