import { beforeEach, describe, expect, it, vi } from 'vitest'

type Res = { data: unknown; error: { code: string; message: string } | null }
const h = vi.hoisted(() => {
  const results: Record<string, unknown> = {}
  const calls: {
    table: string; select: string; selectOpts?: unknown; neq?: [string, string]; eq?: [string, unknown]; order?: [string, unknown]
    gte?: [string, string]; lt?: [string, string]
  }[] = []
  const from = vi.fn((table: string) => {
    const call: (typeof calls)[number] = { table, select: '' }
    calls.push(call)
    const q = {
      select: (s: string, o?: unknown) => {
        call.select = s
        call.selectOpts = o
        return q
      },
      gte: (c: string, v: string) => {
        call.gte = [c, v]
        return q
      },
      lt: (c: string, v: string) => {
        call.lt = [c, v]
        return q
      },
      neq: (c: string, v: string) => {
        call.neq = [c, v]
        return q
      },
      eq: (c: string, v: unknown) => {
        call.eq = [c, v]
        return q
      },
      order: (c: string, o: unknown) => {
        call.order = [c, o]
        return q
      },
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(results[table]).then(res, rej),
    }
    return q
  })
  return { results, calls, from, client: null as unknown }
})
vi.mock('./supabase', () => ({
  get supabase() {
    return h.client
  },
}))

const { fetchLibrary, fetchBookEvents, fetchReceiveCount } = await import('./library')
const ok = (data: unknown): Res => ({ data, error: null })

beforeEach(() => {
  h.calls.length = 0
  h.from.mockClear()
  h.client = { from: h.from }
  h.results.books = ok([
    {
      id: 1, title: 'T', author: null, publisher: null, cover_url: null, created_at: '2026-12-01T00:00:00Z',
      created_by: 'a', description: null, enrich_attempts: 0, enrich_last_error: null, enrich_tried_at: null, enriched_at: null, holder_id: 'a', isbn: null, kdc_code: null,
      metadata_raw: null, metadata_source: null, owner_id: 'a', page_count: null, pass_to_id: null,
      pub_date: null, status: 'AT_HOME', updated_at: 'x',
    },
  ])
  h.results.requests = ok([])
  h.results.reads = ok([])
  h.results.members = ok([{ id: 'a', display_name: '보리', status: 'active' }])
  h.results.events = ok([])
})

describe('fetchLibrary', () => {
  it('네 표를 읽고 ARCHIVED 는 빼고 Library 를 돌려 준다', async () => {
    const lib = await fetchLibrary()
    expect(h.calls.map((c) => c.table).sort()).toEqual(['books', 'members', 'reads', 'requests'])
    expect(h.calls.find((c) => c.table === 'books')?.neq).toEqual(['status', 'ARCHIVED'])
    expect(lib.byId.get(1)?.title).toBe('T')
    expect(lib.name('a')).toBe('보리')
  })

  it.each(['books', 'requests', 'reads', 'members'])('%s 가 오류면 던진다', async (table) => {
    h.results[table] = { data: null, error: { code: 'XX', message: 'x' } }
    await expect(fetchLibrary()).rejects.toBeTruthy()
  })

  it('supabase 가 null 이면 던진다', async () => {
    h.client = null
    await expect(fetchLibrary()).rejects.toBeTruthy()
  })
})

describe('fetchBookEvents', () => {
  it('그 책의 events 를 created_at 오름차순으로', async () => {
    h.results.events = ok([{ id: 1 }])
    await expect(fetchBookEvents(7)).resolves.toEqual([{ id: 1 }])
    const c = h.calls[0]
    expect(c?.table).toBe('events')
    expect(c?.eq).toEqual(['book_id', 7])
    expect(c?.order).toEqual(['created_at', { ascending: true }])
  })

  it('오류면 던진다', async () => {
    h.results.events = { data: null, error: { code: 'XX', message: 'x' } }
    await expect(fetchBookEvents(7)).rejects.toBeTruthy()
  })
})

describe('fetchReceiveCount', () => {
  it('그해(서울) RECEIVE 기록 수만 센다', async () => {
    h.results.events = { data: null, count: 41, error: null }
    await expect(fetchReceiveCount('2026')).resolves.toBe(41)
    const c = h.calls[0]
    expect(c?.table).toBe('events')
    expect(c?.selectOpts).toEqual({ count: 'exact', head: true })
    expect(c?.eq).toEqual(['type', 'RECEIVE'])
    expect(c?.gte).toEqual(['created_at', '2026-01-01T00:00:00+09:00'])
    expect(c?.lt).toEqual(['created_at', '2027-01-01T00:00:00+09:00'])
  })

  it('오류면 던진다', async () => {
    h.results.events = { data: null, count: null, error: { code: 'XX', message: 'x' } }
    await expect(fetchReceiveCount('2026')).rejects.toBeTruthy()
  })
})
