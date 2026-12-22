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

const realtimeMod = await import('./realtime')
const { subscribeMembers } = realtimeMod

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

describe('subscribeLibrary', () => {
  const { subscribeLibrary } = realtimeMod

  it('네 표를 한 채널에서 구독한다', () => {
    subscribeLibrary(() => {})
    expect(h.channel).toHaveBeenCalledTimes(1)
    const tables = h.on.mock.calls.map((c) => (c[1] as { table: string }).table)
    expect(tables).toEqual(['books', 'requests', 'reads', 'events'])
    expect(h.subscribe).toHaveBeenCalledTimes(1)
  })

  it('payload 에서 bookId 를 뽑는다 (books 는 id, 나머지는 book_id, new 없으면 old)', () => {
    const cb = vi.fn()
    subscribeLibrary(cb)
    const handler = (i: number) => h.on.mock.calls[i]?.[2] as (p: unknown) => void
    handler(0)({ new: { id: 5 }, old: {} })
    handler(0)({ new: {}, old: { id: 6 } })
    handler(1)({ new: { book_id: 7 }, old: {} })
    handler(2)({ new: {}, old: { book_id: 8 } })
    handler(3)({ new: { book_id: null }, old: {} })
    expect(cb.mock.calls.map((c) => c[0])).toEqual([
      { table: 'books', bookId: 5 },
      { table: 'books', bookId: 6 },
      { table: 'requests', bookId: 7 },
      { table: 'reads', bookId: 8 },
      { table: 'events', bookId: null },
    ])
  })

  it('해제하면 채널을 지운다', () => {
    subscribeLibrary(() => {})()
    expect(h.removeChannel).toHaveBeenCalledTimes(1)
  })

  it('supabase 가 null 이면 아무것도 하지 않는다', () => {
    h.client = null
    expect(() => subscribeLibrary(() => {})()).not.toThrow()
  })
})
