import { normalizeBookInfo, normalizeRegisterInfo, type BookInfoInput, type RegisterInfoInput } from '../domain/bookInfo'
import type { RegisterMode } from '../domain/register'
import { callRpc, guard } from './rpc'

const run = (f: () => Promise<unknown>): Promise<void> => guard(f).then(() => undefined)

export const requestBook = (id: number): Promise<void> => run(() => callRpc('request_book', { p_book_id: id }))

export const cancelRequest = (id: number): Promise<void> => run(() => callRpc('cancel_request', { p_book_id: id }))

export const finishReading = (id: number, finishedOn: string): Promise<void> =>
  run(() => callRpc('finish_reading', { p_book_id: id, p_finished_on: finishedOn }))

export const markReceived = (ids: number[]): Promise<void> => run(() => callRpc('mark_received', { p_book_ids: ids }))

/** 보냈어요 (T11). 받는 사람별 묶음을 한 번에 */
export const markSent = (ids: number[], to: string): Promise<void> => run(() => callRpc('mark_sent', { p_book_ids: ids, p_to: to }))

export const reclaimBook = (id: number): Promise<void> => run(() => callRpc('reclaim_book', { p_book_id: id }))

export const markReadSeparately = (id: number, finishedOn: string): Promise<void> =>
  run(() => callRpc('mark_read_separately', { p_book_id: id, p_finished_on: finishedOn }))

export const archiveBook = (id: number): Promise<void> => run(() => callRpc('archive_book', { p_book_id: id }))

export function updateBookInfo(id: number, i: BookInfoInput): Promise<void> {
  const n = normalizeBookInfo(i)
  // gen types 는 null 을 적지 않지만 SQL 은 null 을 받는다.
  return run(() =>
    callRpc('update_book_info', {
      p_book_id: id,
      p_title: n.title,
      p_author: n.author as string,
      p_publisher: n.publisher as string,
      p_cover_url: n.coverUrl as string,
    }),
  )
}

/** 주인이 지금 가진 사람을 바로잡는다 (배송 중이 아닐 때). */
export const setBookHolder = (id: number, holder: string, done: boolean): Promise<void> =>
  run(() => callRpc('set_book_holder', { p_book_id: id, p_holder_id: holder, p_holder_done: done }))

/** 직접 입력한 책에 검색 결과의 ISBN·출판사·표지를 채운다 (주인만, ISBN 없는 책만). */
export const fillBookInfo = (id: number, f: { isbn13: string; publisher: string | null; coverUrl: string | null }): Promise<void> =>
  run(() =>
    callRpc('fill_book_info', {
      p_book_id: id,
      p_isbn: f.isbn13,
      // gen types 는 null 을 적지 않지만 SQL 은 null 을 받는다.
      p_publisher: f.publisher as string,
      p_cover_url: f.coverUrl as string,
    }),
  )

/** holder: 주인 말고 다른 멤버가 지금 갖고 있을 때만 (그 사람이 다 읽었는지 함께). */
export function registerBook(
  i: RegisterInfoInput,
  owner: string,
  mode: RegisterMode,
  holder?: { holder: string; done: boolean },
): Promise<number> {
  const n = normalizeRegisterInfo(i)
  // gen types 는 null 을 적지 않지만 SQL 은 null 을 받는다.
  return guard(() =>
    callRpc('register_book', {
      p_title: n.title,
      p_author: n.author as string,
      p_publisher: n.publisher as string,
      p_cover_url: n.coverUrl as string,
      p_isbn: n.isbn as string,
      p_owner_id: owner,
      p_mode: mode,
      ...(holder ? { p_holder_id: holder.holder, p_holder_done: holder.done } : {}),
    }),
  )
}
