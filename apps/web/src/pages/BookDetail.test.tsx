import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildLibrary, type LibraryRows } from '../domain/library'
import { t } from '../i18n'
import { qk } from '../lib/queries'

const h = vi.hoisted(() => ({ fetchMe: vi.fn(), fetchLibrary: vi.fn(), fetchBookEvents: vi.fn(), fetchKdcClasses: vi.fn() }))
vi.mock('../lib/kdc', () => ({ fetchKdcClasses: h.fetchKdcClasses }))
vi.mock('../lib/members', async (orig) => ({ ...(await orig<typeof import('../lib/members')>()), fetchMe: h.fetchMe }))
vi.mock('../lib/library', async (orig) => ({
  ...(await orig<typeof import('../lib/library')>()),
  fetchLibrary: h.fetchLibrary,
  fetchBookEvents: h.fetchBookEvents,
}))

const { BookDetail } = await import('./BookDetail')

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
  { id: 'kong', display_name: '콩이', status: 'active' as const },
]
const read = (id: number, member: string, via: 'CIRCULATION' | 'SEPARATE', day: string) =>
  ({ book_id: id, member_id: member, via, finished_at: `2026-12-${day}T03:00:00Z`, finished_at_edited: false }) as LibraryRows['reads'][number]
const req = (bookId: number, member: string, priority: number) =>
  ({ book_id: bookId, member_id: member, priority, requested_at: `2026-12-0${priority}T00:00:00Z` }) as LibraryRows['requests'][number]

const rows = (over: Partial<LibraryRows> = {}): LibraryRows => ({
  books: [
    book({ id: 1, status: 'READING', holder_id: 'kong' }),
    book({ id: 2, owner_id: 'momo', holder_id: 'bori', status: 'READY_TO_PASS', pass_to_id: 'tofu' }),
    book({ id: 3, owner_id: 'momo', holder_id: 'bori', status: 'HOLDING' }),
  ],
  requests: [req(1, 'bori', 1)],
  reads: [read(1, 'momo', 'CIRCULATION', '05'), read(1, 'tofu', 'SEPARATE', '07')],
  members,
  ...over,
})

const ev = (over: Partial<Record<string, unknown>>) =>
  ({ id: 1, book_id: 1, actor_id: 'momo', from_id: null, to_id: null, payload: null, type: 'FINISH', created_at: '2026-12-03T03:00:00Z', ...over })

let qc: QueryClient
function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>
}
function setup(path = '/books/1', state: unknown = undefined) {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[{ pathname: path, state }]}>
        <Routes>
          <Route path="/books/:id" element={<BookDetail />} />
          <Route path="/shelf" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  h.fetchMe.mockReset().mockResolvedValue({ id: 'bori', displayName: '보리', role: 'member', status: 'active', onboardedAt: 'x', pushTestedAt: null })
  h.fetchLibrary.mockReset().mockResolvedValue(buildLibrary(rows()))
  h.fetchBookEvents.mockReset().mockResolvedValue([])
  h.fetchKdcClasses.mockReset().mockResolvedValue(
    new Map([
      ['8', { ko: '문학', en: '문학' }],
      ['81', { ko: '한국문학', en: '한국문학' }],
    ]),
  )
})

describe('BookDetail', () => {
  it('내 책이면 "내 책", 남의 책이면 "{이름}의 책"', async () => {
    setup('/books/1')
    expect(await screen.findByText(t('book.ownerMine'))).toBeInTheDocument()
  })

  it('남의 책: 주인 이름이 보인다', async () => {
    setup('/books/2')
    expect(await screen.findByText(t('book.owner', { name: '모모' }))).toBeInTheDocument()
  })

  it('상태 한 줄: READING / READY_TO_PASS / HOLDING', async () => {
    setup('/books/1')
    expect(await screen.findByText(t('book.status.READING.line', { holder: '콩이' }))).toBeInTheDocument()
  })

  it('상태 줄 이모지는 한 번만', async () => {
    setup('/books/1')
    const line = await screen.findByTestId('status-line')
    expect(line.textContent?.match(/📖/gu)?.length).toBe(1)
  })

  it('READY_TO_PASS 상태 줄과 보내 달라는 안내', async () => {
    setup('/books/2')
    expect(await screen.findByText(t('book.status.READY_TO_PASS.line', { holder: '보리', to: '두부' }))).toBeInTheDocument()
    expect(screen.getByText(t('book.note.toSend'))).toBeInTheDocument()
  })

  it('HOLDING 상태 줄과 보관 안내', async () => {
    setup('/books/3')
    expect(await screen.findByText(t('book.status.HOLDING.line', { holder: '보리', holderSubj: '보리가' }))).toBeInTheDocument()
    expect(screen.getByText(t('book.note.holding'))).toBeInTheDocument()
  })

  it('읽은 사람에게는 readDone 안내', async () => {
    h.fetchMe.mockResolvedValue({ id: 'momo', displayName: '모모', role: 'member', status: 'active', onboardedAt: 'x', pushTestedAt: null })
    setup('/books/1')
    expect(await screen.findByText(t('book.note.readDone'))).toBeInTheDocument()
  })

  it('여정은 주인 → 읽은 사람 → 지금 → 대기 순서', async () => {
    setup('/books/1')
    await screen.findByText(t('book.ownerMine'))
    const items = within(screen.getByRole('list', { name: t('book.journey') })).getAllByRole('listitem').map((li) => li.textContent)
    // 칩: 보리 (주인) → 모모 → 콩이 · 지금 → 보리 (주인) · 대기 1  (얼굴 글자 포함)
    expect(items).toHaveLength(4)
    expect(items[0]).toContain(`보리${t('book.chip.owner')}`)
    expect(items[1]).toContain('모모')
    expect(items[2]).toContain(`콩이 · ${t('book.chip.now')}`)
    expect(items[3]).toContain(`보리${t('book.chip.owner')} · ${t('book.chip.wait', { n: 1 })}`)
  })

  it('완독자 목록: 따로 읽은 사람 표시', async () => {
    setup('/books/1')
    await screen.findByText(t('book.ownerMine'))
    const list = screen.getByRole('list', { name: t('book.readers') })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('모모')
    expect(items[0]).not.toHaveTextContent(t('book.readSeparately'))
    expect(items[1]).toHaveTextContent('두부')
    expect(items[1]).toHaveTextContent(t('book.readSeparately'))
  })

  it('기록은 접혀 있다가 펼치면 문장과 M/D', async () => {
    h.fetchBookEvents.mockResolvedValue([ev({})])
    setup('/books/1')
    await screen.findByText(t('book.ownerMine'))
    expect(screen.queryByText(t('event.FINISH', { actor: '모모' }))).toBeNull()
    expect(h.fetchBookEvents).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: t('book.log') }))
    expect(await screen.findByText(t('event.FINISH', { actor: '모모' }))).toBeInTheDocument()
    expect(screen.getByText(/12\/3/)).toBeInTheDocument()
  })

  it('이미 보이던 상세는 백그라운드 새로고침이 실패해도 유지', async () => {
    setup()
    await screen.findByText(t('book.readers'))
    h.fetchLibrary.mockRejectedValue(new Error('x'))
    await act(async () => {
      await qc.refetchQueries({ queryKey: qk.library })
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(qc.getQueryState(qk.library)?.status).toBe('error')
    expect(screen.getByText(t('book.readers'))).toBeInTheDocument()
    expect(screen.queryByText(t('book.loadFailed'))).toBeNull()
  })

  it('HOLDING 줄은 받침에 맞는 조사 (밤톨이)', async () => {
    h.fetchLibrary.mockResolvedValue(buildLibrary(rows({
      books: [book({ id: 3, owner_id: 'momo', holder_id: 'chest', status: 'HOLDING' })],
      members: [...members, { id: 'chest', display_name: '밤톨', status: 'active' as const }],
    })))
    const lang = vi.spyOn(navigator, 'language', 'get').mockReturnValue('ko-KR')
    setup('/books/3')
    try {
      expect(await screen.findByText('밤톨이 보관 중')).toBeInTheDocument()
    } finally {
      lang.mockRestore()
    }
    expect(screen.queryByText(/밤톨가/)).toBeNull()
  })

  it('없는 id와 숫자 아닌 id는 못 찾음 + [책장으로]', async () => {
    setup('/books/999')
    expect(await screen.findByText(t('book.notFound'))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t('book.toShelf') }))
    expect(screen.getByTestId('where')).toHaveTextContent('/shelf')
  })

  it('숫자가 아닌 id', async () => {
    setup('/books/abc')
    expect(await screen.findByText(t('book.notFound'))).toBeInTheDocument()
  })

  it('archived-while-open: 보는 중 library에서 책이 사라지면 못 찾음', async () => {
    setup('/books/1')
    await screen.findByText(t('book.ownerMine'))
    await act(async () => {
      qc.setQueryData(qk.library, buildLibrary(rows({ books: rows().books.filter((b) => b.id !== 1) })))
    })
    expect(await screen.findByText(t('book.notFound'))).toBeInTheDocument()
  })

  it('이름을 모르는 멤버는 member.unknown', async () => {
    h.fetchLibrary.mockResolvedValue(buildLibrary(rows({ members: members.filter((m) => m.id !== 'momo') })))
    setup('/books/1')
    await screen.findByText(t('book.ownerMine'))
    const items = within(screen.getByRole('list', { name: t('book.journey') })).getAllByRole('listitem')
    expect(items[1]).toHaveTextContent(t('member.unknown'))
  })

  it('뒤로: 히스토리 없으면 책장으로', async () => {
    setup('/books/1')
    await screen.findByText(t('book.ownerMine'))
    fireEvent.click(screen.getByRole('button', { name: t('book.back') }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/shelf'))
  })

  it('detail-shows-notice: 등록 직후 안내를 한 번 보여 준다', async () => {
    setup('/books/1', { notice: 'register.done' })
    expect(await screen.findByText(t('register.done'))).toBeInTheDocument()
  })

  it('notice 없으면 안내도 없다', async () => {
    setup('/books/1')
    await screen.findByText(t('book.ownerMine'))
    expect(screen.queryByText(t('register.done'))).toBeNull()
  })

  it('장르: kdc 가 있으면 칩으로, 없으면 목록 없음', async () => {
    h.fetchLibrary.mockResolvedValue(buildLibrary(rows({ books: [book({ id: 1, kdc_code: '813.7' })] })))
    setup('/books/1')
    const list = await screen.findByRole('list', { name: t('book.genre') })
    expect(within(list).getByText('문학')).toBeInTheDocument()
    expect(within(list).getByText('한국문학')).toBeInTheDocument()
  })

  it('장르: kdc 가 null 이면 칩 목록이 없다', async () => {
    setup('/books/1')
    await screen.findByText(t('book.ownerMine'))
    await waitFor(() => expect(h.fetchKdcClasses).toHaveBeenCalled())
    expect(screen.queryByRole('list', { name: t('book.genre') })).toBeNull()
  })

  it('장르: 이름표를 못 받아도 오류 없이 칩만 없다', async () => {
    h.fetchKdcClasses.mockRejectedValue(new Error('x'))
    h.fetchLibrary.mockResolvedValue(buildLibrary(rows({ books: [book({ id: 1, kdc_code: '813.7' })] })))
    setup('/books/1')
    await screen.findByText(t('book.ownerMine'))
    await waitFor(() => expect(h.fetchKdcClasses).toHaveBeenCalled())
    expect(screen.queryByRole('list', { name: t('book.genre') })).toBeNull()
  })

  it('완독 딱지: 활성 멤버 전원이 읽었으면 보인다', async () => {
    h.fetchLibrary.mockResolvedValue(
      buildLibrary(rows({ reads: ['bori', 'momo', 'tofu', 'kong'].map((m) => read(1, m, 'CIRCULATION', '05')) })),
    )
    setup('/books/1')
    expect(await screen.findByText(t('book.everyoneRead'))).toBeInTheDocument()
  })

  it('완독 딱지: 한 명 빠지면 없다', async () => {
    h.fetchLibrary.mockResolvedValue(
      buildLibrary(rows({ reads: ['bori', 'momo', 'tofu'].map((m) => read(1, m, 'CIRCULATION', '05')) })),
    )
    setup('/books/1')
    await screen.findByText(t('book.ownerMine'))
    expect(screen.queryByText(t('book.everyoneRead'))).toBeNull()
  })
})
