// 책장 필터·검색과 상태 문구 키. 순수 함수.
import type { MessageKey } from '../i18n'
import { availableActions } from './actions'
import type { LibraryBook } from './library'
import type { BookStatus, MemberId } from './types'

export type ShelfFilter = 'all' | 'requestable' | 'reading' | 'readByMe' | 'mine'

export const SHELF_FILTERS: ShelfFilter[] = ['all', 'requestable', 'reading', 'readByMe', 'mine']

const norm = (s: string) => s.trim().toLocaleLowerCase()

export function filterShelf(books: LibraryBook[], filter: ShelfFilter, me: MemberId, query: string): LibraryBook[] {
  const q = norm(query)
  return books.filter((b) => {
    const byFilter =
      filter === 'all' ||
      (filter === 'requestable' && availableActions(b.state, me).primary.includes('request')) ||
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
