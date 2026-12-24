import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildLibrary, type LibraryRows } from '../domain/library'
import type { FoundBook } from '../domain/register'
import { t } from '../i18n'
import { withSubject } from '../i18n/particle'
import { RpcError } from '../lib/rpc'

const h = vi.hoisted(() => ({ fetchMe: vi.fn(), fetchLibrary: vi.fn(), searchBooks: vi.fn(), registerBook: vi.fn() }))
vi.mock('../lib/members', async (orig) => ({ ...(await orig<typeof import('../lib/members')>()), fetchMe: h.fetchMe }))
vi.mock('../lib/library', async (orig) => ({ ...(await orig<typeof import('../lib/library')>()), fetchLibrary: h.fetchLibrary }))
vi.mock('../lib/books', async (orig) => ({ ...(await orig<typeof import('../lib/books')>()), registerBook: h.registerBook }))
vi.mock('../lib/bookSearch', () => ({ searchBooks: h.searchBooks }))

const { Register } = await import('./Register')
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

const found = (over: Partial<FoundBook> = {}): FoundBook => ({
  isbn13: '9788936434267', title: '고래', author: '천명관', publisher: '문학동네', coverUrl: null, pubYear: '2004', ...over,
})

function Where() {
  const l = useLocation()
  return <p data-testid="where">{l.pathname}|{JSON.stringify(l.state)}</p>
}

function setup(path = '/register') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/register" element={<Register />} />
          <Route path="/shelf" element={<Shelf />} />
          <Route path="/books/:id" element={<Where />} />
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
  h.registerBook.mockReset().mockResolvedValue(42)
})
afterEach(() => vi.useRealTimers())

describe('Register', () => {
  it('v11-head: 제목 아래 안내 한 줄과 동그란 뒤로 버튼', () => {
    setup()
    expect(screen.getByText(t('register.lead'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('book.back') })).toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: t('register.searchLabel') })).toBeInTheDocument()
  })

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

  it('manual-keeps-edited-title: 되돌아갔다 다시 들어와도 고친 제목이 남는다', async () => {
    setup()
    type('모르는책')
    fireEvent.click(screen.getByRole('button', { name: t('register.manualLink') }))
    fireEvent.change(screen.getByLabelText(t('bookInfo.title')), { target: { value: '고친 제목' } })
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('book.back')) }))
    fireEvent.click(screen.getByRole('button', { name: t('register.manualLink') }))
    expect(screen.getByLabelText(t('bookInfo.title'))).toHaveValue('고친 제목')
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

  async function toConfirm() {
    setup()
    type('고래')
    await wait(400)
    await wait(0)
    fireEvent.click(screen.getByRole('button', { name: /고래/ }))
    await wait(0)
  }
  const submit = () => screen.getByRole('button', { name: t('register.submit') })

  it('owner-default-me: 주인은 기본 "나", 칩은 활성 멤버 전원', async () => {
    await toConfirm()
    const owner = screen.getByRole('radiogroup', { name: t('register.owner') })
    expect(within(owner).getAllByRole('radio')).toHaveLength(2)
    expect(screen.getByRole('radio', { name: t('register.ownerMe') })).toBeChecked()
    expect(screen.getByRole('radio', { name: '모모' })).not.toBeChecked()
  })

  it('mode-required: 방식을 골라야 등록할 수 있다', async () => {
    await toConfirm()
    expect(submit()).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: t('register.mode.READ_NOW.self') }))
    expect(submit()).toBeEnabled()
  })

  it('owner-other-third-person: 주인이 모모면 3인칭 문구', async () => {
    await toConfirm()
    expect(screen.getByRole('radio', { name: t('register.mode.ALREADY_READ.self') })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: '모모' }))
    expect(
      screen.getByRole('radio', { name: t('register.mode.ALREADY_READ.other', { name: '모모', nameSubj: withSubject('모모') }) }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: t('register.mode.ALREADY_READ.self') })).toBeNull()
  })

  it('owner-other-literal-ko: 한국어 3인칭 문구 글자 그대로', async () => {
    const lang = vi.spyOn(navigator, 'language', 'get').mockReturnValue('ko-KR')
    try {
      await toConfirm()
      fireEvent.click(screen.getByRole('radio', { name: '모모' }))
      expect(screen.getByRole('radio', { name: '모모가 이미 읽었어요' })).toBeInTheDocument()
      expect(screen.getByRole('radio', { name: '모모가 지금 읽어요' })).toBeInTheDocument()
    } finally {
      lang.mockRestore()
    }
  })

  it('owner-other-literal-en: 영어 3인칭 문구에 한국어 조사가 붙지 않는다', async () => {
    const lang = vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US')
    try {
      await toConfirm()
      fireEvent.click(screen.getByRole('radio', { name: '모모' }))
      expect(screen.getByRole('radio', { name: '모모 has already read it' })).toBeInTheDocument()
      expect(screen.getByRole('radio', { name: '모모 is reading it now' })).toBeInTheDocument()
    } finally {
      lang.mockRestore()
    }
  })

  it('submit-calls-rpc: 고른 주인·방식으로 한 번 등록하고 상세로 이동', async () => {
    await toConfirm()
    fireEvent.click(screen.getByRole('radio', { name: '모모' }))
    fireEvent.click(screen.getByRole('radio', { name: t('register.mode.ALREADY_READ.other', { name: '모모', nameSubj: withSubject('모모') }) }))
    fireEvent.click(submit())
    await wait(0)
    expect(h.registerBook).toHaveBeenCalledTimes(1)
    expect(h.registerBook).toHaveBeenCalledWith(expect.objectContaining({ title: '고래', isbn: '9788936434267' }), 'momo', 'ALREADY_READ')
    expect(screen.getByTestId('where')).toHaveTextContent('/books/42|{"notice":"register.done"}')
  })

  it('holder-other: 이미 읽었어요 + 지금 가진 사람 모모(다 읽음)로 등록', async () => {
    await toConfirm()
    fireEvent.click(screen.getByRole('radio', { name: t('register.mode.ALREADY_READ.self') }))
    const g = screen.getByRole('radiogroup', { name: t('holder.label') })
    expect(within(g).getByRole('radio', { name: t('register.ownerMe') })).toBeChecked()
    fireEvent.click(within(g).getByRole('radio', { name: '모모' }))
    fireEvent.click(screen.getByRole('radio', { name: t('holder.done') }))
    fireEvent.click(submit())
    await wait(0)
    expect(h.registerBook).toHaveBeenCalledWith(expect.objectContaining({ title: '고래' }), 'bori', 'ALREADY_READ', { holder: 'momo', done: true })
  })

  it('holder-hidden-read-now: 지금 읽을래요면 가진 사람 칸 없음', async () => {
    await toConfirm()
    fireEvent.click(screen.getByRole('radio', { name: t('register.mode.READ_NOW.self') }))
    expect(screen.queryByRole('radiogroup', { name: t('holder.label') })).toBeNull()
  })

  it('double-tap-registers-once: 연타해도 한 번', async () => {
    h.registerBook.mockImplementation(() => new Promise((res) => setTimeout(() => res(42), 100)))
    await toConfirm()
    fireEvent.click(screen.getByRole('radio', { name: t('register.mode.READ_NOW.self') }))
    fireEvent.click(submit())
    fireEvent.click(submit())
    await wait(300)
    expect(h.registerBook).toHaveBeenCalledTimes(1)
  })

  it('submit-failure: 실패하면 문구를 보이고 확인 단계에 남는다', async () => {
    h.registerBook.mockRejectedValue(new RpcError('error.badBookInfo'))
    await toConfirm()
    fireEvent.click(screen.getByRole('radio', { name: t('register.mode.READ_NOW.self') }))
    fireEvent.click(submit())
    await wait(0)
    expect(screen.getByText(t('error.badBookInfo'))).toBeInTheDocument()
    expect(submit()).toBeEnabled()
    expect(screen.queryByTestId('where')).toBeNull()
  })
})
