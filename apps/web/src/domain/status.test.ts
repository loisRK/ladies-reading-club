import { describe, expect, it } from 'vitest'
import type { LibraryBook, ReadInfo } from './library'
import { cellOf, page, passedThrough, personSummary, readCount, statusStats } from './status'
import type { BookStatus, ReadVia } from './types'

type Opts = { id: number; status?: BookStatus; owner?: string; holder?: string; passTo?: string | null; queue?: string[]; readers?: Record<string, ReadVia>; reads?: ReadInfo[] }
const mk = (o: Opts): LibraryBook => ({
  id: o.id, title: `책${o.id}`, author: null, publisher: null, coverUrl: null, pageCount: null, kdcCode: null, createdAt: 'x',
  state: {
    book: { status: o.status ?? 'AT_HOME', owner: o.owner ?? 'bori', holder: o.holder ?? o.owner ?? 'bori', passTo: o.passTo ?? null, isbn: null },
    queue: o.queue ?? [], readers: o.readers ?? {}, otherBooks: [],
  },
  reads: o.reads ?? [],
})
const NOW = new Date('2026-12-16T03:00:00Z')

describe('statusStats', () => {
  it('돌고 있는 책 / 전달 대기 / 이번 달 완독(서울)', () => {
    const books = [
      mk({ id: 1 }),
      mk({ id: 2, status: 'READING', holder: 'momo' }),
      mk({ id: 3, status: 'READY_TO_PASS', holder: 'momo', passTo: 'tofu' }),
      mk({ id: 4, status: 'IN_TRANSIT', holder: 'momo', passTo: 'tofu' }),
      mk({ id: 5, status: 'HOLDING', holder: 'momo', reads: [
        { member: 'momo', via: 'CIRCULATION', finishedAt: '2026-12-01T00:00:00Z' },
        { member: 'tofu', via: 'SEPARATE', finishedAt: '2026-11-30T16:00:00Z' }, // 서울 12/1
        { member: 'kong', via: 'CIRCULATION', finishedAt: '2026-11-30T14:00:00Z' }, // 서울 11/30
      ] }),
    ]
    expect(statusStats(books, NOW)).toEqual({ circulating: 4, toHandOver: 2, finishedThisMonth: 2 })
  })
})

describe('cellOf', () => {
  it('보유자: 상태별', () => {
    const c = (status: BookStatus) => cellOf(mk({ id: 1, status, holder: 'momo', passTo: status === 'READING' || status === 'HOLDING' || status === 'AT_HOME' ? null : 'tofu' }).state, 'momo')
    expect(c('READING')).toEqual({ kind: 'reading' })
    expect(c('READY_TO_PASS')).toEqual({ kind: 'toSend' })
    expect(c('IN_TRANSIT')).toEqual({ kind: 'transit' })
    expect(c('RETURNING')).toEqual({ kind: 'returning' })
    expect(c('HOLDING')).toEqual({ kind: 'holding' })
    expect(c('AT_HOME')).toEqual({ kind: 'home' })
  })
  it('받을 차례 / 대기 순번 / 따로 읽음 / 읽음 / 없음', () => {
    const s = mk({ id: 1, status: 'READY_TO_PASS', holder: 'momo', passTo: 'tofu', queue: ['tofu', 'kong'], readers: { bori: 'CIRCULATION', jam: 'SEPARATE' } }).state
    expect(cellOf(s, 'tofu')).toEqual({ kind: 'incoming' })
    expect(cellOf(s, 'kong')).toEqual({ kind: 'queue', n: 2 })
    expect(cellOf(s, 'jam')).toEqual({ kind: 'separate' })
    expect(cellOf(s, 'bori')).toEqual({ kind: 'read' })
    expect(cellOf(s, 'nobody')).toEqual({ kind: 'none' })
  })
})

describe('readCount / passedThrough', () => {
  const books = [mk({ id: 1, readers: { bori: 'CIRCULATION' } }), mk({ id: 2, status: 'READING', owner: 'momo', holder: 'tofu', readers: { bori: 'SEPARATE', momo: 'CIRCULATION' } })]
  it('읽은 권수 (따로 포함)', () => expect(readCount(books, 'bori')).toBe(2))
  it('거쳐 간 사람 = 주인 + 읽은 사람 + 지금 가진 사람', () => {
    expect(passedThrough(books[0] as LibraryBook)).toBe(1)
    expect(passedThrough(books[1] as LibraryBook)).toBe(3)
  })
})

describe('personSummary', () => {
  it('가진 책 / 기다리는 책(순번) / 읽은 책(따로 표시) / 주인인 책', () => {
    const a = mk({ id: 1, status: 'READING', owner: 'momo', holder: 'bori' })
    const b = mk({ id: 2, status: 'READING', owner: 'momo', holder: 'tofu', queue: ['kong', 'bori'] })
    const c = mk({ id: 3, owner: 'bori', readers: { bori: 'SEPARATE' } })
    const p = personSummary([a, b, c], 'bori')
    expect(p.holding.map((x) => x.id)).toEqual([1, 3])
    expect(p.waiting.map((w) => [w.book.id, w.n])).toEqual([[2, 2]])
    expect(p.read).toEqual([{ book: c, separate: true }])
    expect(p.owned.map((x) => x.id)).toEqual([3])
  })
})

describe('page (10권씩)', () => {
  const xs = Array.from({ length: 23 }, (_, i) => i)
  it('쪽 수와 그 쪽 항목', () => {
    expect(page(xs, 0).pages).toBe(3)
    expect(page(xs, 0).items).toEqual(xs.slice(0, 10))
    expect(page(xs, 2).items).toEqual([20, 21, 22])
  })
  it('범위를 벗어나면 마지막·첫 쪽으로', () => {
    expect(page(xs, 9).index).toBe(2)
    expect(page(xs, -1).index).toBe(0)
  })
  it('0개면 1쪽, 빈 목록', () => expect(page([], 0)).toEqual({ items: [], pages: 1, index: 0 }))
})
