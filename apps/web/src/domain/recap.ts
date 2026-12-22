// 12월 결산 (시안 v1.1 홈 결산 카드 + 스토리). 순수 함수. 서울 기준 올해.
// 따로 읽었어요(SEPARATE)도 읽은 책으로 센다.
import { seoulToday } from '../lib/date'
import type { Library, LibraryBook } from './library'
import type { MemberId } from './types'

export type YearRecap = {
  year: string
  /** 올해 누군가 다 읽은 책 수 */
  bookCount: number
  /** 올해 한 권이라도 다 읽은 사람 수 */
  readerCount: number
  /** 올해 읽힌 책, 마지막으로 다 읽힌 순서 (최대 12권, 표지 모음용) */
  books: LibraryBook[]
  /** 올해 읽은 사람이 가장 많은 책. 같으면 더 최근에 다 읽힌 책 */
  top: { book: LibraryBook; readers: number; everyone: boolean } | null
  /** 내 올해 완독 수와 모임 순위 (같은 권수면 같은 등수). 0권이면 rank null */
  mine: { count: number; rank: number | null }
}

const COVERS = 12
const yearOf = (iso: string) => seoulToday(new Date(iso)).slice(0, 4)

export function yearRecap(lib: Pick<Library, 'books' | 'activeMembers'>, me: MemberId, now: Date = new Date()): YearRecap {
  const year = seoulToday(now).slice(0, 4)
  const perBook = lib.books
    .map((book) => {
      const reads = book.reads.filter((r) => yearOf(r.finishedAt) === year)
      const last = reads.reduce((m, r) => (r.finishedAt > m ? r.finishedAt : m), '')
      return { book, reads, last }
    })
    .filter((x) => x.reads.length > 0)
    .sort((a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : 0))

  const counts = new Map<MemberId, number>()
  for (const x of perBook) for (const r of x.reads) counts.set(r.member, (counts.get(r.member) ?? 0) + 1)

  let top: YearRecap['top'] = null
  for (const x of perBook) {
    const readers = new Set(x.reads.map((r) => r.member)).size
    if (top === null || readers > top.readers) {
      top = { book: x.book, readers, everyone: lib.activeMembers.length > 0 && lib.activeMembers.every((m) => x.reads.some((r) => r.member === m.id)) }
    }
  }

  const myCount = counts.get(me) ?? 0
  const rank = myCount === 0 ? null : 1 + [...counts.values()].filter((n) => n > myCount).length

  return {
    year,
    bookCount: perBook.length,
    readerCount: counts.size,
    books: perBook.slice(0, COVERS).map((x) => x.book),
    top,
    mine: { count: myCount, rank },
  }
}

/** 홈 결산 카드: 서울 기준 12월이고 올해 읽은 책이 있을 때만 */
export function showRecapCard(recap: YearRecap, now: Date = new Date()): boolean {
  return seoulToday(now).slice(5, 7) === '12' && recap.bookCount > 0
}
