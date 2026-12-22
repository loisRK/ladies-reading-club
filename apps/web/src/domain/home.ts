import type { Library, LibraryBook } from './library'
import type { BookStatus, MemberId } from './types'

export type IncomingGroup = { from: MemberId; books: LibraryBook[] }
/** RETURNING(주인에게 돌려보냄)이면 toOwner=true */
export type OutgoingGroup = { to: MemberId; toOwner: boolean; books: LibraryBook[] }
/** position은 1부터 */
export type WaitingItem = { book: LibraryBook; position: number }
export type HomeSections = {
  incoming: IncomingGroup[]
  outgoing: OutgoingGroup[]
  reading: LibraryBook[]
  holding: LibraryBook[]
  waiting: WaitingItem[]
}

const PASSING: readonly BookStatus[] = ['READY_TO_PASS', 'IN_TRANSIT', 'RETURNING']

/** 받을 책: 홈 📥 칸·앱 배지·푸시가 모두 이 정의를 쓴다 */
export function isIncoming(b: LibraryBook, me: MemberId): boolean {
  return b.state.book.passTo === me && PASSING.includes(b.state.book.status)
}

export function incomingCount(lib: Pick<Library, 'books'>, me: MemberId): number {
  return lib.books.filter((b) => isIncoming(b, me)).length
}

/** 내 차례까지의 순번(1부터). 대기열에 없으면 null */
export function queuePosition(b: LibraryBook, me: MemberId): number | null {
  const { holder, passTo } = b.state.book
  const rest = b.state.queue.filter((m) => m !== holder && m !== passTo)
  const i = rest.indexOf(me)
  if (i < 0) return null
  return i + 1 + (passTo ? 1 : 0)
}

function groupBy<T>(books: LibraryBook[], key: (b: LibraryBook) => string, make: (k: string, b: LibraryBook) => T, add: (g: T, b: LibraryBook) => void): T[] {
  const m = new Map<string, T>()
  for (const b of books) {
    const k = key(b)
    const g = m.get(k)
    if (g) add(g, b)
    else m.set(k, make(k, b))
  }
  return [...m.values()]
}

export function homeSections(lib: Pick<Library, 'books'>, me: MemberId): HomeSections {
  const mineHeld = lib.books.filter((b) => b.state.book.holder === me)
  const incomingBooks = lib.books.filter((b) => isIncoming(b, me))
  const outgoingBooks = mineHeld.filter((b) => b.state.book.passTo !== null && b.state.book.passTo !== me && PASSING.includes(b.state.book.status))

  const waiting: WaitingItem[] = []
  for (const book of lib.books) {
    if (book.state.book.passTo === me) continue
    const position = queuePosition(book, me)
    if (position !== null) waiting.push({ book, position })
  }

  return {
    incoming: groupBy<IncomingGroup>(incomingBooks, (b) => b.state.book.holder, (from, b) => ({ from, books: [b] }), (g, b) => g.books.push(b)),
    outgoing: groupBy<OutgoingGroup>(
      outgoingBooks,
      (b) => b.state.book.passTo ?? '',
      (to, b) => ({ to, toOwner: b.state.book.status === 'RETURNING', books: [b] }),
      (g, b) => g.books.push(b),
    ),
    reading: mineHeld.filter((b) => b.state.book.status === 'READING' && !Object.hasOwn(b.state.readers, me)),
    holding: mineHeld.filter((b) => b.state.book.status === 'HOLDING'),
    waiting,
  }
}

export function isHomeEmpty(s: HomeSections): boolean {
  return s.incoming.length + s.outgoing.length + s.reading.length + s.holding.length + s.waiting.length === 0
}
