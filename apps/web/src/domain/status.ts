// 현황 탭 (시안 v1.1 vStatus). 순수 함수.
import { seoulToday } from '../lib/date'
import { queuePosition } from './home'
import type { LibraryBook } from './library'
import type { BookState, MemberId } from './types'

export const PAGE_SIZE = 10

export type StatusStats = { circulating: number; toHandOver: number; finishedThisMonth: number }

/** 돌고 있는 책(주인 책장 아님) / 전달 대기(보낼 차례·보내는 중·반납 중) / 이번 달(서울) 다 읽은 수 */
export function statusStats(books: LibraryBook[], now: Date = new Date()): StatusStats {
  const month = seoulToday(now).slice(0, 7)
  return {
    circulating: books.filter((b) => b.state.book.status !== 'AT_HOME').length,
    toHandOver: books.filter((b) => ['READY_TO_PASS', 'IN_TRANSIT', 'RETURNING'].includes(b.state.book.status)).length,
    finishedThisMonth: books.reduce((n, b) => n + b.reads.filter((r) => seoulToday(new Date(r.finishedAt)).slice(0, 7) === month).length, 0),
  }
}

export type Cell =
  | { kind: 'reading' | 'toSend' | 'transit' | 'returning' | 'holding' | 'home' | 'incoming' | 'separate' | 'read' | 'none' }
  | { kind: 'queue'; n: number }

const HELD = { READING: 'reading', READY_TO_PASS: 'toSend', IN_TRANSIT: 'transit', RETURNING: 'returning', HOLDING: 'holding', AT_HOME: 'home' } as const

/** 책 × 사람 표의 칸 하나 (시안 cellOf 순서: 보유 → 받을 차례 → 대기 → 따로 읽음 → 읽음) */
export function cellOf(state: BookState, m: MemberId): Cell {
  const { status, holder, passTo } = state.book
  if (holder === m && status !== 'ARCHIVED') return { kind: HELD[status] }
  if (passTo === m) return { kind: 'incoming' }
  const n = queuePosition({ state } as LibraryBook, m)
  if (n !== null) return { kind: 'queue', n }
  const via = state.readers[m]
  if (via === 'SEPARATE') return { kind: 'separate' }
  if (via) return { kind: 'read' }
  return { kind: 'none' }
}

export const readCount = (books: LibraryBook[], m: MemberId): number => books.filter((b) => Object.hasOwn(b.state.readers, m)).length

/** 거쳐 간 사람 = 주인 + 읽은 사람 + 지금 가진 사람 (중복 없이) */
export function passedThrough(b: LibraryBook): number {
  return new Set([b.state.book.owner, b.state.book.holder, ...Object.keys(b.state.readers)]).size
}

export type PersonSummary = {
  holding: LibraryBook[]
  waiting: { book: LibraryBook; n: number }[]
  read: { book: LibraryBook; separate: boolean }[]
  owned: LibraryBook[]
}

export function personSummary(books: LibraryBook[], m: MemberId): PersonSummary {
  const waiting: PersonSummary['waiting'] = []
  for (const book of books) {
    if (book.state.book.passTo === m) continue
    const n = queuePosition(book, m)
    if (n !== null) waiting.push({ book, n })
  }
  return {
    holding: books.filter((b) => b.state.book.holder === m),
    waiting,
    read: books.filter((b) => Object.hasOwn(b.state.readers, m)).map((book) => ({ book, separate: book.state.readers[m] === 'SEPARATE' })),
    owned: books.filter((b) => b.state.book.owner === m),
  }
}

/** 10개씩 나누기. 범위를 벗어난 쪽 번호는 첫·마지막 쪽으로 */
export function page<T>(xs: T[], index: number, size: number = PAGE_SIZE): { items: T[]; pages: number; index: number } {
  const pages = Math.max(1, Math.ceil(xs.length / size))
  const i = Math.min(Math.max(0, index), pages - 1)
  return { items: xs.slice(i * size, i * size + size), pages, index: i }
}
