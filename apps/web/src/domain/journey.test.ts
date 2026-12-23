import { describe, expect, it } from 'vitest'
import { journey, journeyChain } from './journey'
import type { LibraryBook } from './library'
import type { BookStatus, ReadVia } from './types'

type Opts = {
  status: BookStatus
  holder?: string
  passTo?: string | null
  queue?: string[]
  reads?: [string, ReadVia][] // 완독 순서
}
const mk = (o: Opts): LibraryBook => {
  const reads = (o.reads ?? []).map(([member, via], i) => ({ member, via, finishedAt: `2026-12-${String(i + 1).padStart(2, '0')}T00:00:00Z` }))
  return {
    id: 1,
    title: 't',
    author: null,
    publisher: null,
    coverUrl: null,
    pageCount: null, kdcCode: null,
    createdAt: '2026-12-01T00:00:00Z',
    state: {
      book: { status: o.status, owner: 'bori', holder: o.holder ?? 'bori', passTo: o.passTo ?? null, isbn: null },
      queue: o.queue ?? [],
      readers: Object.fromEntries(reads.map((r) => [r.member, r.via])),
      otherBooks: [],
    },
    reads,
  }
}

describe('journey', () => {
  it('simple-circulation: 주인 → 완독자 순서, 지금 읽는 사람, 대기', () => {
    const j = journey(mk({ status: 'READING', holder: 'dubu', queue: ['kong'], reads: [['bori', 'CIRCULATION'], ['momo', 'CIRCULATION']] }))
    expect(j).toEqual({ owner: 'bori', readers: ['momo'], now: { kind: 'reading', holder: 'dubu' }, waiting: ['kong'] })
  })

  it('owner-returned-then-lent: 주인이 처음부터 읽은 책이 돌아왔다 나가도 주인은 맨 앞에만', () => {
    const j = journey(mk({ status: 'READING', holder: 'kong', reads: [['bori', 'CIRCULATION'], ['momo', 'CIRCULATION'], ['dubu', 'CIRCULATION']] }))
    expect(j.readers).toEqual(['momo', 'dubu'])
  })

  it('separate-reader-excluded', () => {
    const j = journey(mk({ status: 'AT_HOME', reads: [['momo', 'SEPARATE'], ['dubu', 'CIRCULATION']] }))
    expect(j.readers).toEqual(['dubu'])
  })

  it('lend-first-owner-read-later: 주인이 나중에 읽으면 읽은 자리에 한 번 더', () => {
    const j = journey(mk({ status: 'AT_HOME', reads: [['momo', 'CIRCULATION'], ['bori', 'CIRCULATION'], ['dubu', 'CIRCULATION']] }))
    expect(j.owner).toBe('bori')
    expect(j.readers).toEqual(['momo', 'bori', 'dubu'])
  })

  it('보유자가 이미 읽었으면 READING이어도 now 없음', () => {
    const j = journey(mk({ status: 'READING', holder: 'momo', reads: [['momo', 'CIRCULATION']] }))
    expect(j.now).toBeNull()
  })

  it('holding', () => {
    expect(journey(mk({ status: 'HOLDING', holder: 'momo', reads: [['momo', 'CIRCULATION']] })).now).toEqual({ kind: 'holding', holder: 'momo' })
  })

  it('passing: READY_TO_PASS·RETURNING·IN_TRANSIT, 대기에서 passTo는 뺀다', () => {
    for (const status of ['READY_TO_PASS', 'RETURNING', 'IN_TRANSIT'] as const) {
      const j = journey(mk({ status, holder: 'momo', passTo: 'dubu', queue: ['dubu', 'kong'], reads: [['momo', 'CIRCULATION']] }))
      expect(j.now).toEqual({ kind: 'passing', holder: 'momo', to: 'dubu' })
      expect(j.waiting).toEqual(['kong'])
    }
  })

  it('at-home-null-now', () => {
    expect(journey(mk({ status: 'AT_HOME', queue: ['momo'] }))).toMatchObject({ now: null, waiting: ['momo'] })
  })
})

describe('journeyChain (시안 v1.1 지나온 길 칩)', () => {
  it('주인 → 읽은 사람 → 지금 읽는 사람 → 대기 순번', () => {
    const b = mk({ status: 'READING', holder: 'kong', queue: ['tofu', 'jam'], reads: [['momo', 'CIRCULATION']] })
    expect(journeyChain(b)).toEqual([
      { member: 'bori', tag: 'path', owner: true },
      { member: 'momo', tag: 'path', owner: false },
      { member: 'kong', tag: 'now', owner: false },
      { member: 'tofu', tag: 'wait', owner: false, n: 1 },
      { member: 'jam', tag: 'wait', owner: false, n: 2 },
    ])
  })
  it('보낼 차례: 마지막 읽은 사람이 지금, 받는 사람은 받을 차례 (대기에서 빠짐)', () => {
    const b = mk({ status: 'READY_TO_PASS', holder: 'momo', passTo: 'tofu', queue: ['tofu'], reads: [['momo', 'CIRCULATION']] })
    expect(journeyChain(b)).toEqual([
      { member: 'bori', tag: 'path', owner: true },
      { member: 'momo', tag: 'now', owner: false },
      { member: 'tofu', tag: 'next', owner: false },
    ])
  })
  it('주인 책장에 있으면 주인이 지금 (한 번만)', () => {
    expect(journeyChain(mk({ status: 'AT_HOME' }))).toEqual([{ member: 'bori', tag: 'now', owner: true }])
  })
  it('돌아온 책: 마지막에 주인이 다시 지금', () => {
    const b = mk({ status: 'AT_HOME', holder: 'bori', reads: [['momo', 'CIRCULATION']] })
    expect(journeyChain(b).map((c) => [c.member, c.tag])).toEqual([['bori', 'path'], ['momo', 'path'], ['bori', 'now']])
  })
  it('따로 읽은 사람은 길에 없다', () => {
    const b = mk({ status: 'HOLDING', holder: 'momo', reads: [['tofu', 'SEPARATE'], ['momo', 'CIRCULATION']] })
    expect(journeyChain(b).map((c) => c.member)).toEqual(['bori', 'momo'])
  })
})
