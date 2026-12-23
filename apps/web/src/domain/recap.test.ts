import { describe, expect, it } from 'vitest'
import type { LibraryBook, ReadInfo } from './library'
import { showRecapCard, yearRecap } from './recap'

const mk = (id: number, reads: [string, string][]): LibraryBook => ({
  id,
  title: `책${id}`,
  author: null,
  publisher: null,
  coverUrl: null,
  pageCount: null, kdcCode: null,
  createdAt: '2026-01-01T00:00:00Z',
  state: { book: { status: 'AT_HOME', owner: 'bori', holder: 'bori', passTo: null, isbn: null }, queue: [], readers: {}, otherBooks: [] },
  reads: reads.map(([member, finishedAt]): ReadInfo => ({ member, via: 'CIRCULATION', finishedAt })),
})
const members = ['bori', 'momo', 'tofu'].map((id) => ({ id, name: id }))
const NOW = new Date('2026-12-16T03:00:00Z')

describe('yearRecap', () => {
  const books = [
    mk(1, [['bori', '2026-03-01T00:00:00Z'], ['momo', '2026-04-01T00:00:00Z'], ['tofu', '2026-05-01T00:00:00Z']]),
    mk(2, [['bori', '2026-11-01T00:00:00Z'], ['momo', '2026-12-01T00:00:00Z']]),
    mk(3, [['bori', '2025-12-31T14:00:00Z']]), // 서울 2025-12-31 23시 → 작년
    mk(4, [['momo', '2025-12-31T16:00:00Z']]), // 서울 2026-01-01 01시 → 올해
    mk(5, []),
  ]
  const r = yearRecap({ books, activeMembers: members }, 'bori', NOW)

  it('year: 서울 기준 올해', () => expect(r.year).toBe('2026'))
  it('book-count: 올해 누군가 다 읽은 책 수 (같은 책 한 번)', () => expect(r.bookCount).toBe(3))
  it('reader-count: 올해 한 권이라도 읽은 사람 수', () => expect(r.readerCount).toBe(3))
  it('covers: 올해 마지막으로 다 읽힌 순서, 최대 12권', () => expect(r.books.map((b) => b.id)).toEqual([2, 1, 4]))
  it('top: 올해 읽은 사람이 가장 많은 책, 모두 읽었으면 everyone', () => {
    expect(r.top?.book.id).toBe(1)
    expect(r.top?.readers).toBe(3)
    expect(r.top?.everyone).toBe(true)
  })
  it('mine: 내 올해 완독 수와 순위 (같은 권수면 같은 등수)', () => {
    expect(r.mine).toEqual({ count: 2, rank: 2 }) // momo 3, bori 2, tofu 1
    expect(yearRecap({ books, activeMembers: members }, 'tofu', NOW).mine).toEqual({ count: 1, rank: 3 })
  })
  it('tie-rank: 같은 권수는 같은 등수', () => {
    const t = [mk(1, [['bori', '2026-03-01T00:00:00Z'], ['momo', '2026-03-02T00:00:00Z']])]
    expect(yearRecap({ books: t, activeMembers: members }, 'momo', NOW).mine).toEqual({ count: 1, rank: 1 })
  })
  it('top-tie: 읽은 사람 수가 같으면 더 최근에 다 읽힌 책', () => {
    const t = [mk(1, [['bori', '2026-03-01T00:00:00Z']]), mk(2, [['momo', '2026-06-01T00:00:00Z']])]
    expect(yearRecap({ books: t, activeMembers: members }, 'bori', NOW).top).toEqual({ book: t[1], readers: 1, everyone: false })
  })
  it('none: 0권이면 top 없음, 내 순위 없음', () => {
    const e = yearRecap({ books: [mk(1, [])], activeMembers: members }, 'bori', NOW)
    expect(e.bookCount).toBe(0)
    expect(e.top).toBeNull()
    expect(e.mine).toEqual({ count: 0, rank: null })
  })
})

describe('showRecapCard', () => {
  const one = yearRecap({ books: [mk(1, [['bori', '2026-03-01T00:00:00Z']])], activeMembers: members }, 'bori', NOW)
  it('12월(서울)이고 올해 읽은 책이 있으면', () => expect(showRecapCard(one, NOW)).toBe(true))
  it('11월이면 숨김', () => expect(showRecapCard(one, new Date('2026-11-30T14:00:00Z'))).toBe(false))
  it('서울은 이미 12월 1일이면 보임 (UTC 11월 30일 15시)', () => expect(showRecapCard(one, new Date('2026-11-30T15:00:00Z'))).toBe(true))
  it('올해 읽은 책이 없으면 숨김', () => {
    const none = yearRecap({ books: [], activeMembers: members }, 'bori', NOW)
    expect(showRecapCard(none, NOW)).toBe(false)
  })
})
