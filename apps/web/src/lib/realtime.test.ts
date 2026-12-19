import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const subscribe = vi.fn()
  const on = vi.fn()
  const channel = vi.fn()
  const removeChannel = vi.fn()
  return { subscribe, on, channel, removeChannel, client: null as unknown }
})
vi.mock('./supabase', () => ({
  get supabase() {
    return h.client
  },
}))

const { subscribeMembers } = await import('./realtime')

beforeEach(() => {
  const ch = { on: h.on, subscribe: h.subscribe }
  h.on.mockReset().mockReturnValue(ch)
  h.subscribe.mockReset().mockReturnValue(ch)
  h.channel.mockReset().mockReturnValue(ch)
  h.removeChannel.mockReset()
  h.client = { channel: h.channel, removeChannel: h.removeChannel }
})

describe('subscribeMembers', () => {
  it('members 표 변경을 구독하고 변경 때마다 콜백을 부른다', () => {
    const cb = vi.fn()
    subscribeMembers(cb)
    expect(h.on).toHaveBeenCalledWith(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'members' },
      expect.any(Function),
    )
    expect(h.subscribe).toHaveBeenCalled()
    const handler = h.on.mock.calls[0]?.[2] as () => void
    handler()
    expect(cb).toHaveBeenCalledTimes(1)
  })

  it('구독마다 채널 이름이 다르다', () => {
    subscribeMembers(() => {})
    subscribeMembers(() => {})
    const [a, b] = h.channel.mock.calls.map((c) => c[0] as string)
    expect(a).toMatch(/^members-changes-/)
    expect(a).not.toBe(b)
  })

  it('해제하면 채널을 지운다', () => {
    const off = subscribeMembers(() => {})
    off()
    expect(h.removeChannel).toHaveBeenCalledTimes(1)
  })

  it('supabase 가 null 이면 아무것도 하지 않는다', () => {
    h.client = null
    expect(() => subscribeMembers(() => {})()).not.toThrow()
  })
})
