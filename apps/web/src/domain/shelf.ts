// 책장 필터·검색과 상태 문구 키. 순수 함수.
import type { MessageKey } from '../i18n'
import { availableActions, type UiAction } from './actions'
import type { LibraryBook } from './library'
import type { BookState, BookStatus, MemberId } from './types'

export type ShelfFilter = 'all' | 'requestable' | 'reading' | 'readByMe' | 'mine'

export const SHELF_FILTERS: ShelfFilter[] = ['all', 'requestable', 'reading', 'readByMe', 'mine']

const norm = (s: string) => s.trim().toLocaleLowerCase()

export function filterShelf(books: LibraryBook[], filter: ShelfFilter, me: MemberId, query: string): LibraryBook[] {
  const q = norm(query)
  return books.filter((b) => {
    const byFilter =
      filter === 'all' ||
      // 신청 가능: 지금 쉬고 있는 책(책장·보관 중)만. 누가 읽는 중이거나 넘어가는 중인 책은 대기만 할 수 있어 빼 둔다
      (filter === 'requestable' && (b.state.book.status === 'AT_HOME' || b.state.book.status === 'HOLDING') &&
        availableActions(b.state, me).primary.includes('request')) ||
      (filter === 'reading' && b.state.book.status === 'READING') ||
      (filter === 'readByMe' && Object.hasOwn(b.state.readers, me)) ||
      (filter === 'mine' && b.state.book.owner === me)
    if (!byFilter) return false
    if (q === '') return true
    return norm(b.title).includes(q) || norm(b.author ?? '').includes(q)
  })
}

export type ShownStatus = Exclude<BookStatus, 'ARCHIVED'>

/** 상세의 한 줄. 변수: {holder} {to} {owner} */
export function statusLineKey(s: BookStatus): MessageKey {
  return `book.status.${s as ShownStatus}.line`
}

/** 카드 뱃지 */
export function statusBadgeKey(s: BookStatus): MessageKey {
  return `book.status.${s as ShownStatus}.badge`
}

/** 책장 카드에 바로 보이는 버튼 (시안 v1.1 카드: 하나만, 취소·더보기는 상세에서) */
export const CARD_ACTIONS: UiAction[] = ['receive', 'finish', 'send', 'reclaim', 'request']

export type CardNote =
  | { key: 'shelf.note.sent'; to: MemberId }
  | { key: 'shelf.note.queue'; n: number }
  | { key: 'shelf.note.holding' | 'shelf.note.home' | 'shelf.note.read' | 'shelf.note.mine' }

/** 카드에 버튼이 없을 때 보이는 한 줄 (시안 actionFor 순서). 아무것도 없으면 null */
export function cardNote(state: BookState, me: MemberId): CardNote | null {
  if (availableActions(state, me).primary.some((a) => CARD_ACTIONS.includes(a))) return null
  const { status, holder, passTo, owner } = state.book
  if (holder === me) {
    if (status === 'IN_TRANSIT' && passTo) return { key: 'shelf.note.sent', to: passTo }
    if (status === 'HOLDING') return { key: 'shelf.note.holding' }
    if (status === 'AT_HOME') return { key: 'shelf.note.home' }
  }
  const rest = state.queue.filter((m) => m !== holder && m !== passTo)
  const i = rest.indexOf(me)
  if (i >= 0) return { key: 'shelf.note.queue', n: i + 1 + (passTo ? 1 : 0) }
  if (Object.hasOwn(state.readers, me)) return { key: 'shelf.note.read' }
  if (owner === me) return { key: 'shelf.note.mine' }
  return null
}
