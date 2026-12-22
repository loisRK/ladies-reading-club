import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const rpc = vi.fn()
  return { rpc, client: null as { rpc: typeof rpc } | null }
})
vi.mock('./supabase', () => ({
  get supabase() {
    return h.client
  },
}))

const b = await import('./books')
const { RpcError } = await import('./rpc')

beforeEach(() => {
  h.rpc.mockReset()
  h.rpc.mockResolvedValue({ data: null, error: null })
  h.client = { rpc: h.rpc }
})

describe('책 RPC 래퍼', () => {
  it('requestBook', async () => {
    await b.requestBook(3)
    expect(h.rpc).toHaveBeenCalledWith('request_book', { p_book_id: 3 })
  })
  it('cancelRequest', async () => {
    await b.cancelRequest(3)
    expect(h.rpc).toHaveBeenCalledWith('cancel_request', { p_book_id: 3 })
  })
  it('finishReading', async () => {
    await b.finishReading(3, '2026-12-20')
    expect(h.rpc).toHaveBeenCalledWith('finish_reading', { p_book_id: 3, p_finished_on: '2026-12-20' })
  })
  it('markReceived', async () => {
    await b.markReceived([1, 2])
    expect(h.rpc).toHaveBeenCalledWith('mark_received', { p_book_ids: [1, 2] })
  })
  it('markSent', async () => {
    await b.markSent([3, 4], 'momo')
    expect(h.rpc).toHaveBeenCalledWith('mark_sent', { p_book_ids: [3, 4], p_to: 'momo' })
  })
  it('reclaimBook', async () => {
    await b.reclaimBook(3)
    expect(h.rpc).toHaveBeenCalledWith('reclaim_book', { p_book_id: 3 })
  })
  it('markReadSeparately', async () => {
    await b.markReadSeparately(3, '2026-12-01')
    expect(h.rpc).toHaveBeenCalledWith('mark_read_separately', { p_book_id: 3, p_finished_on: '2026-12-01' })
  })
  it('archiveBook', async () => {
    await b.archiveBook(3)
    expect(h.rpc).toHaveBeenCalledWith('archive_book', { p_book_id: 3 })
  })
  it('updateBookInfo 는 다듬어서 보낸다', async () => {
    await b.updateBookInfo(3, { title: '  궤도 ', author: '  ', publisher: ' 문학 ', coverUrl: '' })
    expect(h.rpc).toHaveBeenCalledWith('update_book_info', {
      p_book_id: 3,
      p_title: '궤도',
      p_author: null,
      p_publisher: '문학',
      p_cover_url: null,
    })
  })
  it('registerBook 은 다듬어서 보내고 새 책 id 를 돌려준다', async () => {
    h.rpc.mockResolvedValue({ data: 42, error: null })
    const id = await b.registerBook({ title: '  궤도 ', author: ' ', publisher: ' 문학 ', coverUrl: '', isbn: ' 9788936434267 ' }, 'momo', 'READ_NOW')
    expect(id).toBe(42)
    expect(h.rpc).toHaveBeenCalledWith('register_book', {
      p_title: '궤도',
      p_author: null,
      p_publisher: '문학',
      p_cover_url: null,
      p_isbn: '9788936434267',
      p_owner_id: 'momo',
      p_mode: 'READ_NOW',
    })
  })
  it('알려진 P0001 메시지는 key 로 남는다', async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'error.sameIsbnBusy' } })
    await expect(b.requestBook(3)).rejects.toMatchObject({ key: 'error.sameIsbnBusy' })
  })
  it('모르는 메시지는 error.unknown', async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'whatever' } })
    const e = await b.archiveBook(3).catch((x: unknown) => x)
    expect(e).toBeInstanceOf(RpcError)
    expect((e as InstanceType<typeof RpcError>).key).toBe('error.unknown')
  })
  it('rpc 호출이 던져도(네트워크 오류) error.unknown', async () => {
    h.rpc.mockRejectedValue(new TypeError('Failed to fetch'))
    const e = await b.requestBook(1).catch((x: unknown) => x)
    expect(e).toBeInstanceOf(RpcError)
    expect((e as InstanceType<typeof RpcError>).key).toBe('error.unknown')
  })
  it('클라이언트가 없으면 error.unknown', async () => {
    h.client = null
    await expect(b.requestBook(1)).rejects.toMatchObject({ key: 'error.unknown' })
  })
})
