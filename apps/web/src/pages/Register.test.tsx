import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildLibrary, type LibraryRows } from '../domain/library'
import type { FoundBook } from '../domain/register'
import { t } from '../i18n'

const h = vi.hoisted(() => ({ fetchMe: vi.fn(), fetchLibrary: vi.fn(), searchBooks: vi.fn() }))
vi.mock('../lib/members', async (orig) => ({ ...(await orig<typeof import('../lib/members')>()), fetchMe: h.fetchMe }))
vi.mock('../lib/library', async (orig) => ({ ...(await orig<typeof import('../lib/library')>()), fetchLibrary: h.fetchLibrary }))
vi.mock('../lib/bookSearch', () => ({ searchBooks: h.searchBooks }))

const { Register } = await import('./Register')
const { Shelf } = await import('./Shelf')

type B = LibraryRows['books'][number]
const book = (over: Partial<B> & { id: number }): B => ({
  author: null, cover_url: null, created_at: '2026-12-01T00:00:00Z', created_by: 'bori', description: null,
  enriched_at: null, holder_id: 'bori', isbn: null, kdc_code: null, metadata_raw: null, metadata_source: null,
  owner_id: 'bori', page_count: null, pass_to_id: null, pub_date: null, publisher: null, status: 'AT_HOME',
  title: `책${over.id}`, updated_at: '2026-12-01T00:00:00Z', ...over,
})
const members = [{ id: 'bori', display_name: '보리', status: 'active' as const }]
const lib = (books: B[]) => buildLibrary({ books, requests: [], reads: [], members })

const found = (over: Partial<FoundBook> = {}): FoundBook => ({
  isbn13: '9788936434267', title: '고래', author: '천명관', publisher: '문학동네', coverUrl: null, pubYear: '2004', ...over,
})

function setup(path = '/register') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/register" element={<Register />} />
          <Route path="/shelf" element={<Shelf />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
const type = (value: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value } })
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

beforeEach(() => {
  vi.useFakeTimers()
  h.fetchMe.mockReset().mockResolvedValue({ id: 'bori', displayName: '보리', role: 'member', status: 'active', onboardedAt: 'x', pushTestedAt: null })
  h.fetchLibrary.mockReset().mockResolvedValue(lib([]))
  h.searchBooks.mockReset().mockResolvedValue([found()])
})
afterEach(() => vi.useRealTimers())

describe('Register', () => {
  it('debounced-search: 400ms 뒤에 한 번만 찾는다', async () => {
    setup()
    type('고래')
    await wait(399)
    expect(h.searchBooks).not.toHaveBeenCalled()
    await wait(1)
    expect(h.searchBooks).toHaveBeenCalledTimes(1)
    expect(h.searchBooks).toHaveBeenCalledWith('고래')
  })

  it('blank-query-no-call: 빈칸만 치면 찾지 않고 문구도 없다', async () => {
    setup()
    type('   ')
    await wait(1000)
    expect(h.searchBooks).not.toHaveBeenCalled()
    expect(screen.queryByText(t('register.searching'))).toBeNull()
    expect(screen.queryByText(t('register.noResults'))).toBeNull()
    expect(screen.queryByText(t('register.searchFailed'))).toBeNull()
  })

  it('stale-response-ignored: 늦게 온 "고" 응답은 보이지 않는다', async () => {
    const pending = new Map<string, (r: FoundBook[]) => void>()
    h.searchBooks.mockImplementation((q: string) => new Promise<FoundBook[]>((res) => pending.set(q, res)))
    setup()
    type('고')
    await wait(400)
    await wait(0)
    type('고래')
    await wait(400)
    await wait(0)
    await act(async () => pending.get('고래')?.([found({ title: '고래' })]))
    await act(async () => pending.get('고')?.([found({ isbn13: null, title: '고슴도치' })]))
    await wait(0)
    expect(screen.getAllByText('고래').length).toBeGreaterThan(0)
    expect(screen.queryByText('고슴도치')).toBeNull()
  })

  it('states: 검색 중 / 0건 / 실패, 직접 입력 링크는 늘 보임', async () => {
    h.searchBooks.mockImplementation(() => new Promise(() => {}))
    setup()
    expect(screen.getByRole('button', { name: t('register.manualLink') })).toBeInTheDocument()
    type('고래')
    await wait(400)
    expect(screen.getByText(t('register.searching'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('register.manualLink') })).toBeInTheDocument()
  })

  it('states: 0건', async () => {
    h.searchBooks.mockResolvedValue([])
    setup()
    type('고래')
    await wait(400)
    await wait(0)
    expect(screen.getByText(t('register.noResults'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('register.manualLink') })).toBeInTheDocument()
  })

  it('states: 실패', async () => {
    h.searchBooks.mockRejectedValue(new Error('x'))
    setup()
    type('고래')
    await wait(400)
    await wait(0)
    expect(screen.getByText(t('register.searchFailed'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('register.manualLink') })).toBeInTheDocument()
  })

  it('in-club-warning: 같은 ISBN 책이 모임에 있으면 그 줄에 안내', async () => {
    h.fetchLibrary.mockResolvedValue(lib([book({ id: 1, isbn: '9788936434267' })]))
    h.searchBooks.mockResolvedValue([found(), found({ isbn13: '9791190090018', title: '다른책' })])
    setup()
    await wait(0)
    type('고래')
    await wait(400)
    await wait(0)
    expect(screen.getAllByText(t('register.inClub'))).toHaveLength(1)
    expect(screen.getByRole('button', { name: /고래/ })).toHaveTextContent(t('register.inClub'))
  })

  it('pick-opens-confirm: 결과를 누르면 확인 단계', async () => {
    setup()
    type('고래')
    await wait(400)
    await wait(0)
    fireEvent.click(screen.getByRole('button', { name: /고래/ }))
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(screen.getAllByText('고래').length).toBeGreaterThan(0)
    expect(screen.queryByText(t('register.manualLink'))).toBeNull()
  })

  it('manual-prefill-and-validate: 검색어가 제목 칸에 들어가고 제목이 비면 못 넘어간다', async () => {
    setup()
    type('모르는책')
    fireEvent.click(screen.getByRole('button', { name: t('register.manualLink') }))
    const title = screen.getByLabelText(t('bookInfo.title'))
    expect(title).toHaveValue('모르는책')
    expect(screen.queryByLabelText(t('bookInfo.coverUrl'))).toBeNull()
    fireEvent.change(title, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: t('common.next') }))
    expect(screen.getByText(t('bookInfo.error.title'))).toBeInTheDocument()
    expect(screen.getByLabelText(t('bookInfo.title'))).toBeInTheDocument()
    fireEvent.change(title, { target: { value: '모르는책' } })
    fireEvent.click(screen.getByRole('button', { name: t('common.next') }))
    expect(screen.queryByLabelText(t('bookInfo.title'))).toBeNull()
  })

  it('shelf-entry: 책장의 제목 줄 링크와 빈 상태 버튼이 /register로', async () => {
    h.fetchLibrary.mockResolvedValue(lib([book({ id: 1 })]))
    setup('/shelf')
    await wait(0)
    expect(screen.getByRole('link', { name: t('shelf.add') })).toHaveAttribute('href', '/register')
  })

  it('shelf-entry: 빈 책장', async () => {
    setup('/shelf')
    await wait(0)
    expect(screen.getByRole('link', { name: t('shelf.addFirst') })).toHaveAttribute('href', '/register')
  })
})
