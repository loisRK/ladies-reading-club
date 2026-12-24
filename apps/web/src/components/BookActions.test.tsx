import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { UiAction } from '../domain/actions'
import { buildLibrary, type LibraryRows } from '../domain/library'
import { t } from '../i18n'
import { qk } from '../lib/queries'

const h = vi.hoisted(() => ({
  requestBook: vi.fn(), cancelRequest: vi.fn(), finishReading: vi.fn(), markReceived: vi.fn(),
  reclaimBook: vi.fn(), markReadSeparately: vi.fn(), archiveBook: vi.fn(), updateBookInfo: vi.fn(),
}))
vi.mock('../lib/books', () => h)
// 정보 수정 칸(BookInfoForm)이 책 목록·내 정보를 읽는다
const lm = vi.hoisted(() => ({ fetchLibrary: vi.fn(), fetchMe: vi.fn() }))
vi.mock('../lib/library', async (orig) => ({ ...(await orig<typeof import('../lib/library')>()), fetchLibrary: lm.fetchLibrary }))
vi.mock('../lib/members', async (orig) => ({ ...(await orig<typeof import('../lib/members')>()), fetchMe: lm.fetchMe }))

const { BookActions } = await import('./BookActions')
const { RpcError } = await import('../lib/rpc')
const { seoulToday } = await import('../lib/date')

type B = LibraryRows['books'][number]
const book = (over: Partial<B> & { id: number }): B => ({
  author: '김초엽', cover_url: null, created_at: '2026-12-01T00:00:00Z', created_by: 'bori', description: null,
  enrich_attempts: 0, enrich_last_error: null, state_since: '2026-12-01T00:00:00Z', enrich_tried_at: null, enriched_at: null, holder_id: 'bori', isbn: null, kdc_code: null, metadata_raw: null, metadata_source: null,
  owner_id: 'bori', page_count: null, pass_to_id: null, pub_date: null, publisher: '허블', status: 'AT_HOME',
  title: `책${over.id}`, updated_at: '2026-12-01T00:00:00Z', ...over,
})
const members = [
  { id: 'bori', display_name: '보리', status: 'active' as const },
  { id: 'momo', display_name: '모모', status: 'active' as const },
  { id: 'tofu', display_name: '두부', status: 'active' as const },
]
const read = (id: number, member: string, via: 'CIRCULATION' | 'SEPARATE') =>
  ({ book_id: id, member_id: member, via, finished_at: '2026-12-05T03:00:00Z', finished_at_edited: false }) as LibraryRows['reads'][number]
const req = (bookId: number, member: string, priority: number) =>
  ({ book_id: bookId, member_id: member, priority, requested_at: '2026-12-02T00:00:00Z' }) as LibraryRows['requests'][number]

let qc: QueryClient
function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>
}
function setup(b: B, me: string, over: Partial<LibraryRows> = {}, only?: UiAction[]) {
  const lib = buildLibrary({ books: [b], requests: [], reads: [], members, ...over })
  const lb = lib.byId.get(b.id)
  if (!lb) throw new Error('no book')
  qc = new QueryClient()
  const spy = vi.spyOn(qc, 'invalidateQueries')
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/books/1']}>
        <BookActions book={lb} me={me} only={only} />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { spy }
}
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  for (const f of Object.values(h)) f.mockReset().mockResolvedValue(undefined)
  lm.fetchLibrary.mockReset().mockResolvedValue({ books: [], byId: new Map(), name: () => null, activeMembers: [] })
  lm.fetchMe.mockReset().mockResolvedValue({ id: 'bori', displayName: '보리', role: 'member', status: 'active', onboardedAt: 'x', pushTestedAt: null })
})

describe('BookActions', () => {
  it('보유자 READING 이면 [다 읽었어요]만 있고, 읽은 멤버는 버튼이 없다', () => {
    setup(book({ id: 1, status: 'READING', holder_id: 'momo' }), 'momo')
    expect(screen.getByRole('button', { name: t('book.action.finish') })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('book.action.request') })).toBeNull()
  })

  it('읽은 멤버에게는 버튼이 하나도 없다', () => {
    setup(book({ id: 1, status: 'READING', holder_id: 'momo' }), 'tofu', { reads: [read(1, 'tofu', 'CIRCULATION')] })
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('owner-at-home-label: 주인·집·안 읽음이면 "지금 읽을래요"', () => {
    setup(book({ id: 1 }), 'bori')
    expect(screen.getByRole('button', { name: t('book.action.startReading') })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('book.action.request') })).toBeNull()
  })

  it('owner-at-home-label: 주인이 아니면 "읽고 싶어요", 누르면 신청', async () => {
    const { spy } = setup(book({ id: 1 }), 'momo')
    expect(screen.queryByRole('button', { name: t('book.action.startReading') })).toBeNull()
    click(t('book.action.request'))
    await waitFor(() => expect(h.requestBook).toHaveBeenCalledWith(1))
    await waitFor(() => expect(screen.getByText(t('book.done.request'))).toBeInTheDocument())
    expect(spy).toHaveBeenCalledWith({ queryKey: qk.library })
    expect(spy).toHaveBeenCalledWith({ queryKey: qk.bookEvents(1) })
  })

  it('owner-at-home-label: 주인이어도 책이 집에 없으면 "읽고 싶어요"', () => {
    setup(book({ id: 1, status: 'READING', holder_id: 'momo' }), 'bori')
    expect(screen.getByRole('button', { name: t('book.action.request') })).toBeInTheDocument()
  })

  it('cancel 은 첫 클릭에 확인 문구만, 두 번째에 RPC', async () => {
    setup(book({ id: 1, status: 'READING', holder_id: 'momo' }), 'tofu', { requests: [req(1, 'tofu', 1)] })
    click(t('book.action.cancel'))
    expect(h.cancelRequest).not.toHaveBeenCalled()
    expect(screen.getByText(t('book.action.cancelAsk'))).toBeInTheDocument()
    click(t('book.action.cancelConfirm'))
    await waitFor(() => expect(h.cancelRequest).toHaveBeenCalledWith(1))
  })

  it('edit-cancel: 정보 고치기를 취소하면 완료 문구가 없다', () => {
    setup(book({ id: 1 }), 'bori')
    click(t('book.action.more'))
    click(t('book.action.edit'))
    click(t('common.cancel'))
    expect(screen.queryByText(t('book.done.edit'))).toBeNull()
    expect(screen.queryByLabelText(t('bookInfo.title'))).toBeNull()
  })

  it('주인이 [지금 읽을래요]를 누르면 "읽기 시작했어요"', async () => {
    setup(book({ id: 1 }), 'bori')
    click(t('book.action.startReading'))
    await waitFor(() => expect(h.requestBook).toHaveBeenCalledWith(1))
    await waitFor(() => expect(screen.getByText(t('book.done.startReading'))).toBeInTheDocument())
    expect(screen.queryByText(t('book.done.request'))).toBeNull()
  })

  it('성공 직후 새로고침이 끝나기 전에는 버튼이 잠겨 있다', async () => {
    const { spy } = setup(book({ id: 1 }), 'momo')
    const releases: (() => void)[] = []
    spy.mockImplementation(() => new Promise<void>((r) => { releases.push(r) }))
    click(t('book.action.request'))
    await waitFor(() => expect(h.requestBook).toHaveBeenCalled())
    await waitFor(() => expect(spy).toHaveBeenCalled())
    expect(screen.getByRole('button', { name: t('book.action.request') })).toBeDisabled()
    await act(async () => { releases.forEach((r) => r()) })
    await waitFor(() => expect(screen.getByRole('button', { name: t('book.action.request') })).toBeEnabled())
  })

  it('삭제는 더보기 → 책 정보 수정 안, 2단계 확인 뒤 성공하면 /shelf', async () => {
    setup(book({ id: 1 }), 'bori')
    click(t('book.action.more'))
    expect(screen.queryByRole('button', { name: t('book.action.archive') })).toBeNull()
    click(t('book.action.edit'))
    click(t('book.delete'))
    expect(h.archiveBook).not.toHaveBeenCalled()
    expect(screen.getByText(t('book.deleteAsk'))).toBeInTheDocument()
    click(t('book.deleteConfirm'))
    await waitFor(() => expect(h.archiveBook).toHaveBeenCalledWith(1))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/shelf'))
  })

  it('날짜 칸은 오늘이 기본, max 도 오늘, 비우면 [확인] 꺼짐', () => {
    setup(book({ id: 1, status: 'READING', holder_id: 'momo' }), 'momo')
    click(t('book.action.finish'))
    const input = screen.getByLabelText(t('book.action.date'))
    expect(input).toHaveAttribute('type', 'date')
    expect(input).toHaveValue(seoulToday())
    expect(input).toHaveAttribute('max', seoulToday())
    fireEvent.change(input, { target: { value: '' } })
    expect(screen.getByRole('button', { name: t('book.action.confirm') })).toBeDisabled()
  })

  it('double-tap-single-call: 확인을 연속 두 번 눌러도 finishReading 은 한 번', async () => {
    let release: () => void = () => {}
    h.finishReading.mockImplementation(() => new Promise<void>((r) => { release = r }))
    setup(book({ id: 1, status: 'READING', holder_id: 'momo' }), 'momo')
    click(t('book.action.finish'))
    const ok = screen.getByRole('button', { name: t('book.action.confirm') })
    // 한 번의 act 안에서 두 번: React 가 다시 그리기 전이라 disabled 가 반영되기 전. 잠금 ref 만이 막는다.
    act(() => {
      fireEvent.click(ok)
      fireEvent.click(ok)
    })
    expect(h.finishReading).toHaveBeenCalledTimes(1)
    expect(h.finishReading).toHaveBeenCalledWith(1, seoulToday())
    release()
    await waitFor(() => expect(screen.getByText(t('book.done.finish'))).toBeInTheDocument())
    expect(h.finishReading).toHaveBeenCalledTimes(1)
  })

  it('따로 읽었어요는 더보기 → 날짜 → markReadSeparately', async () => {
    setup(book({ id: 1, status: 'READING', holder_id: 'momo' }), 'tofu')
    click(t('book.action.more'))
    click(t('book.action.separate'))
    fireEvent.click(screen.getByRole('button', { name: t('book.action.confirm') }))
    await waitFor(() => expect(h.markReadSeparately).toHaveBeenCalledWith(1, seoulToday()))
  })

  it('RpcError 는 사전 문구로 보여 주고 다시 누를 수 있다', async () => {
    h.requestBook.mockRejectedValueOnce(new RpcError('error.sameIsbnBusy'))
    setup(book({ id: 1 }), 'momo')
    click(t('book.action.request'))
    await waitFor(() => expect(screen.getByText(t('error.sameIsbnBusy'))).toBeInTheDocument())
    click(t('book.action.request'))
    await waitFor(() => expect(h.requestBook).toHaveBeenCalledTimes(2))
  })

  it('받았어요 / 돌려받기는 확인 없이 바로', async () => {
    setup(book({ id: 1, status: 'HOLDING', holder_id: 'momo' }), 'bori')
    click(t('book.action.reclaim'))
    await waitFor(() => expect(h.reclaimBook).toHaveBeenCalledWith(1))
  })

  it('받았어요는 markReceived([id])', async () => {
    setup(book({ id: 1, status: 'READY_TO_PASS', holder_id: 'bori', pass_to_id: 'momo' }), 'momo')
    click(t('book.action.receive'))
    await waitFor(() => expect(h.markReceived).toHaveBeenCalledWith([1]))
  })

  it('RPC 는 성공했는데 새로고침이 실패해도 완료 문구만 보인다', async () => {
    const { spy } = setup(book({ id: 1 }), 'momo')
    spy.mockRejectedValue(new Error('network'))
    click(t('book.action.request'))
    await waitFor(() => expect(screen.getByText(t('book.done.request'))).toBeInTheDocument())
    expect(screen.queryByText(t('error.unknown'))).toBeNull()
  })

  it('only-receive: 받을 차례인 책에 only=[receive]면 [받았어요]만 있고 [더보기]는 없다', () => {
    setup(book({ id: 1, status: 'READY_TO_PASS', holder_id: 'bori', pass_to_id: 'momo' }), 'momo', {}, ['receive'])
    expect(screen.getByRole('button', { name: t('book.action.receive') })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('book.action.more') })).toBeNull()
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })

  it('only-finish-date-step: only=[finish]도 날짜 칸을 거쳐 finishReading', async () => {
    setup(book({ id: 1, status: 'READING', holder_id: 'momo' }), 'momo', {}, ['finish'])
    expect(screen.queryByRole('button', { name: t('book.action.more') })).toBeNull()
    click(t('book.action.finish'))
    fireEvent.click(screen.getByRole('button', { name: t('book.action.confirm') }))
    await waitFor(() => expect(h.finishReading).toHaveBeenCalledWith(1, seoulToday()))
  })
})
