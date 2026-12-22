import type { Library, LibraryBook } from './library'
import { isReturnTrip } from './transition'
import type { BookStatus, MemberId } from './types'

export type IncomingGroup = { from: MemberId; books: LibraryBook[] }
/** 주인에게 돌려보내는 중(RETURNING, 또는 보낸 반납)이면 toOwner=true. 보낸 책(IN_TRANSIT)도 받을 때까지 남는다 */
export type OutgoingGroup = { to: MemberId; toOwner: boolean; books: LibraryBook[] }
/** position은 1부터 */
export type WaitingItem = { book: LibraryBook; position: number }
export type HomeSections = {
  incoming: IncomingGroup[]
  outgoing: OutgoingGroup[]
  reading: LibraryBook[]
  /** 남이 다 읽고 보관 중인 내 책 (☕ 쉬고 있는 내 책, [돌려받기]) */
  resting: LibraryBook[]
  /** 내가 다 읽고 보관 중인 책 */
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

/** 키별로 묶는다. 그룹 순서는 처음 나온 책 순서 */
function groupBy(books: LibraryBook[], key: (b: LibraryBook) => string): Map<string, LibraryBook[]> {
  const m = new Map<string, LibraryBook[]>()
  for (const b of books) {
    const k = key(b)
    const list = m.get(k)
    if (list) list.push(b)
    else m.set(k, [b])
  }
  return m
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
    incoming: [...groupBy(incomingBooks, (b) => b.state.book.holder)].map(([from, books]) => ({ from, books })),
    outgoing: [...groupBy(outgoingBooks, (b) => `${b.state.book.passTo}|${isReturnTrip(b.state)}`)].map(([, books]) => ({
      to: books[0]?.state.book.passTo ?? '',
      toOwner: books[0] ? isReturnTrip(books[0].state) : false,
      books,
    })),
    reading: mineHeld.filter((b) => b.state.book.status === 'READING' && !Object.hasOwn(b.state.readers, me)),
    resting: lib.books.filter((b) => b.state.book.owner === me && b.state.book.holder !== me && b.state.book.status === 'HOLDING'),
    holding: mineHeld.filter((b) => b.state.book.status === 'HOLDING'),
    waiting,
  }
}

export const isSent = (b: LibraryBook): boolean => b.state.book.status === 'IN_TRANSIT'

/** "오늘 할 일 N개": 받을 묶음(보내는 사람별) + 아직 안 보낸 책이 있는 보낼 묶음 + 읽는 책 */
export function todoCount(s: HomeSections): number {
  return s.incoming.length + s.outgoing.filter((g) => g.books.some((b) => !isSent(b))).length + s.reading.length
}

/** 지금 읽는 책의 다음 차례 (대기열 첫 사람, 보유자 제외). 없으면 null */
export function nextReader(b: LibraryBook): MemberId | null {
  return b.state.queue.find((m) => m !== b.state.book.holder) ?? null
}

/** 할 일·신청·쉬고 있는 내 책이 모두 없으면 빈 상태 (보관 중인 책만 있어도 빈 상태 카드를 보여 줌) */
export function isHomeEmpty(s: HomeSections): boolean {
  return todoCount(s) + s.waiting.length + s.resting.length === 0
}
