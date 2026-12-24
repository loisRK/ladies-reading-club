import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildLibrary, type LibraryRows } from '../domain/library'
import { t } from '../i18n'
import { qk } from '../lib/queries'

const h = vi.hoisted(() => ({ fetchMe: vi.fn(), fetchLibrary: vi.fn() }))
vi.mock('../lib/members', async (orig) => ({ ...(await orig<typeof import('../lib/members')>()), fetchMe: h.fetchMe }))
vi.mock('../lib/library', async (orig) => ({ ...(await orig<typeof import('../lib/library')>()), fetchLibrary: h.fetchLibrary }))

const { Shelf } = await import('./Shelf')

type B = LibraryRows['books'][number]
const book = (over: Partial<B> & { id: number }): B => ({
  author: null, cover_url: null, created_at: '2026-12-01T00:00:00Z', created_by: 'bori', description: null,
  enrich_attempts: 0, enrich_last_error: null, state_since: '2026-12-01T00:00:00Z', enrich_tried_at: null, enriched_at: null, holder_id: 'bori', isbn: null, kdc_code: null, metadata_raw: null, metadata_source: null,
  owner_id: 'bori', page_count: null, pass_to_id: null, pub_date: null, publisher: null, status: 'AT_HOME',
  title: `책${over.id}`, updated_at: '2026-12-01T00:00:00Z', ...over,
})
const members = [
  { id: 'bori', display_name: '보리', status: 'active' as const },
  { id: 'momo', display_name: '모모', status: 'active' as const },
]
const lib = (books: B[]) => buildLibrary({ books, requests: [], reads: [], members })
const books = [
  book({ id: 1, title: '궤도', author: '김초엽', created_at: '2026-12-01T00:00:00Z' }),
  book({ id: 2, title: '고래', author: '천명관', owner_id: 'momo', holder_id: 'momo', status: 'READING', created_at: '2026-12-03T00:00:00Z' }),
  book({ id: 3, title: '0 영 ZERO 零', owner_id: 'momo', holder_id: 'momo', created_at: '2026-12-02T00:00:00Z' }),
]

const cardLinks = () => screen.getAllByRole('link').filter((l) => l.getAttribute('href')?.startsWith('/books/'))

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>
}
function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/shelf']}>
        <Routes>
          <Route path="/shelf" element={<Shelf />} />
          <Route path="/books/:id" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  h.fetchMe.mockReset().mockResolvedValue({ id: 'bori', displayName: '보리', role: 'member', status: 'active', onboardedAt: 'x', pushTestedAt: null })
  h.fetchLibrary.mockReset().mockResolvedValue(lib(books))
})

describe('Shelf', () => {
  it('카드 버튼은 작은 글씨 한 줄', async () => {
    setup()
    await screen.findByRole('link', { name: /궤도/ })
    const [btn] = screen.getAllByRole('button', { name: t('book.action.request') })
    if (!btn) throw new Error('no request button')
    expect(btn.className).toContain('text-sm')
    expect(btn.className).toContain('whitespace-nowrap')
  })

  it('칩 5개, 기본은 전체, 최근 등록순 카드', async () => {
    setup()
    await screen.findByRole('link', { name: /궤도/ })
    expect(within(screen.getByRole('radiogroup', { name: t('shelf.filters') })).getAllByRole('radio')).toHaveLength(5)
    expect(screen.getByRole('radiogroup', { name: t('shelf.filters') }).className).toContain('no-scrollbar')
    expect(screen.getByRole('radio', { name: t('shelf.filter.all') })).toBeChecked()
    const order = cardLinks().map((l) => l.getAttribute('href'))
    expect(order).toEqual(['/books/2', '/books/3', '/books/1'])
  })

  it('v11-card: 주인 줄·상태 배지, 카드마다 버튼 하나 또는 안내 한 줄', async () => {
    h.fetchLibrary.mockResolvedValue(
      buildLibrary({
        books,
        requests: [],
        reads: [{ book_id: 3, member_id: 'bori', via: 'SEPARATE', finished_at: '2026-12-05T00:00:00Z', finished_at_edited: false }],
        members,
      }),
    )
    setup()
    const whale = await screen.findByRole('link', { name: /고래/ })
    expect(within(whale).getByText(t('book.owner', { name: '모모' }))).toBeInTheDocument()
    expect(within(screen.getByRole('link', { name: /궤도/ })).getByText(t('book.ownerMine'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('book.action.request') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('book.action.startReading') })).toBeInTheDocument()
    expect(screen.getByText(t('shelf.note.read'))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('book.action.more') })).toBeNull()
  })

  it('칩을 누르면 목록이 바뀐다', async () => {
    setup()
    await screen.findByRole('link', { name: /궤도/ })
    fireEvent.click(screen.getByRole('radio', { name: t('shelf.filter.reading') }))
    expect(cardLinks()).toHaveLength(1)
    expect(screen.getByRole('link', { name: /고래/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: t('shelf.filter.mine') }))
    expect(screen.getByRole('link', { name: /궤도/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /고래/ })).not.toBeInTheDocument()
  })

  it('검색창 입력으로 거른다 (공백·대소문자 무시)', async () => {
    setup()
    await screen.findByRole('link', { name: /궤도/ })
    const box = screen.getByRole('searchbox')
    expect(box).toHaveAttribute('type', 'search')
    fireEvent.change(box, { target: { value: '  zero ' } })
    expect(cardLinks()).toHaveLength(1)
    expect(screen.getByRole('link', { name: /0 영 ZERO 零/ })).toBeInTheDocument()
  })

  it('카드 안에 버튼이 없고 카드는 링크 하나', async () => {
    setup()
    await screen.findByRole('link', { name: /궤도/ })
    const cards = cardLinks()
    expect(cards).toHaveLength(3)
    for (const c of cards) expect(within(c).queryByRole('button')).toBeNull()
  })

  it('카드를 누르면 /books/<id> 로 간다', async () => {
    setup()
    fireEvent.click(await screen.findByRole('link', { name: /궤도/ }))
    expect(screen.getByTestId('where')).toHaveTextContent('/books/1')
  })

  it('카드에 상태 뱃지가 보인다', async () => {
    setup()
    await screen.findByRole('link', { name: /궤도/ })
    expect(within(screen.getByRole('link', { name: /고래/ })).getByText(t('book.status.READING.badge'))).toBeInTheDocument()
  })

  it('필터 결과가 없으면 안내 문구', async () => {
    setup()
    await screen.findByRole('link', { name: /궤도/ })
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '없는책' } })
    expect(screen.getByText(t('shelf.emptyFiltered'))).toBeInTheDocument()
  })

  it('책이 0권이면 shelf.empty', async () => {
    h.fetchLibrary.mockResolvedValue(lib([]))
    setup()
    expect(await screen.findByText(t('shelf.empty'))).toBeInTheDocument()
    expect(screen.queryByText(t('shelf.emptyFiltered'))).not.toBeInTheDocument()
  })

  it('이미 보이던 목록은 백그라운드 새로고침이 실패해도 유지', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/shelf']}>
          <Routes><Route path="/shelf" element={<Shelf />} /></Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    await screen.findByRole('link', { name: /궤도/ })
    h.fetchLibrary.mockRejectedValue(new Error('x'))
    await act(async () => {
      await qc.refetchQueries({ queryKey: qk.library })
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(qc.getQueryState(qk.library)?.fetchStatus).toBe('idle')
    expect(qc.getQueryState(qk.library)?.status).toBe('error')
    expect(screen.getByRole('link', { name: /궤도/ })).toBeInTheDocument()
    expect(screen.queryByText(t('shelf.loadFailed'))).toBeNull()
  })

  it('토글이 제목 줄 안에 있고 처음엔 표지 보기', async () => {
    setup()
    await screen.findByRole('link', { name: /궤도/ })
    const header = document.querySelector('[data-page-title]') as HTMLElement
    expect(within(header).getByRole('radiogroup', { name: t('shelf.view.label') })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: t('shelf.view.cover') })).toBeChecked()
    expect(screen.getByText(t('shelf.total', { n: 3 }))).toBeInTheDocument()
    expect(within(screen.getByRole('link', { name: /고래/ })).getByText(t('book.status.READING.badge'))).toBeInTheDocument()
  })

  it('책등 보기: 오래된 책부터, 모임 책 권수, 배지 없음', async () => {
    setup()
    await screen.findByRole('link', { name: /궤도/ })
    fireEvent.click(screen.getByRole('radio', { name: t('shelf.view.spine') }))
    expect(cardLinks().map((l) => l.getAttribute('href'))).toEqual(['/books/1', '/books/3', '/books/2'])
    expect(screen.getByText(t('shelf.total', { n: 3 }))).toBeInTheDocument()
    for (const l of cardLinks()) expect(within(l).queryByText(t('book.status.READING.badge'))).toBeNull()
  })

  it('쌓아서 보기: 최근 책이 맨 위, 필터 적용', async () => {
    setup()
    await screen.findByRole('link', { name: /궤도/ })
    fireEvent.click(screen.getByRole('radio', { name: t('shelf.view.stack') }))
    expect(screen.getByTestId('stack-base')).toBeInTheDocument()
    expect(cardLinks().map((l) => l.getAttribute('href'))).toEqual(['/books/2', '/books/3', '/books/1'])
    fireEvent.click(screen.getByRole('radio', { name: t('shelf.filter.mine') }))
    expect(cardLinks()).toHaveLength(1)
  })

  it('책등 보기에서 필터·검색하면 책등이 줄어든다', async () => {
    setup()
    await screen.findByRole('link', { name: /궤도/ })
    fireEvent.click(screen.getByRole('radio', { name: t('shelf.view.spine') }))
    fireEvent.click(screen.getByRole('radio', { name: t('shelf.filter.mine') }))
    expect(cardLinks()).toHaveLength(1)
    fireEvent.click(screen.getByRole('radio', { name: t('shelf.filter.all') }))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '고래' } })
    expect(cardLinks()).toHaveLength(1)
  })

  it('책등 보기를 고르면 다시 열어도 책등 보기', async () => {
    setup()
    await screen.findByRole('link', { name: /궤도/ })
    fireEvent.click(screen.getByRole('radio', { name: t('shelf.view.spine') }))
    cleanup()
    setup()
    await screen.findByRole('link', { name: /궤도/ })
    expect(screen.getByRole('radio', { name: t('shelf.view.spine') })).toBeChecked()
    expect(screen.getByText(t('shelf.total', { n: 3 }))).toBeInTheDocument()
  })

  it('필터 결과가 0권이면 두 보기 모두 안내 문구', async () => {
    setup()
    await screen.findByRole('link', { name: /궤도/ })
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '없는책' } })
    expect(screen.getByText(t('shelf.emptyFiltered'))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: t('shelf.view.spine') }))
    expect(screen.getByText(t('shelf.emptyFiltered'))).toBeInTheDocument()
  })

  it('불러오기 실패하면 [다시 해 보기]', async () => {
    h.fetchLibrary.mockRejectedValueOnce(new Error('x'))
    setup()
    const retry = await screen.findByRole('button', { name: t('common.retry') })
    fireEvent.click(retry)
    await waitFor(() => expect(screen.getByRole('link', { name: /궤도/ })).toBeInTheDocument())
  })
})
