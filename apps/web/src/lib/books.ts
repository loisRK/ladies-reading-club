import { normalizeBookInfo, type BookInfoInput } from '../domain/bookInfo'
import { RpcError, callRpc } from './rpc'

/** 어떤 예외가 나도 RpcError 로 바꿔 던진다. */
async function run(f: () => Promise<unknown>): Promise<void> {
  try {
    await f()
  } catch (e) {
    throw e instanceof RpcError ? e : new RpcError('error.unknown')
  }
}

export const requestBook = (id: number): Promise<void> => run(() => callRpc('request_book', { p_book_id: id }))

export const cancelRequest = (id: number): Promise<void> => run(() => callRpc('cancel_request', { p_book_id: id }))

export const finishReading = (id: number, finishedOn: string): Promise<void> =>
  run(() => callRpc('finish_reading', { p_book_id: id, p_finished_on: finishedOn }))

export const markReceived = (ids: number[]): Promise<void> => run(() => callRpc('mark_received', { p_book_ids: ids }))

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
