import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildLibrary, type LibraryRows } from '../domain/library'
import { currentLocale, t } from '../i18n'
import { formatSeoulFullDate } from '../lib/date'
import { withSubject } from '../i18n/particle'
import { qk } from '../lib/queries'

const h = vi.hoisted(() => ({ fetchMe: vi.fn(), fetchLibrary: vi.fn(), fetchShippingOf: vi.fn(), markSent: vi.fn(), markReceived: vi.fn(), fetchReceiveCount: vi.fn() }))
vi.mock('../lib/books', async (orig) => ({ ...(await orig<typeof import('../lib/books')>()), markSent: h.markSent, markReceived: h.markReceived }))
vi.mock('../lib/members', async (orig) => ({
  ...(await orig<typeof import('../lib/members')>()),
  fetchMe: h.fetchMe,
  fetchShippingOf: h.fetchShippingOf,
}))
vi.mock('../lib/library', async (orig) => ({
  ...(await orig<typeof import('../lib/library')>()),
  fetchLibrary: h.fetchLibrary,
  fetchReceiveCount: h.fetchReceiveCount,
}))

const { Home } = await import('./Home')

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
const req = (bookId: number, member: string, priority: number) =>
  ({ book_id: bookId, member_id: member, priority, requested_at: `2026-12-0${priority}T00:00:00Z` }) as LibraryRows['requests'][number]
const rowsOf = (books: B[], requests: LibraryRows['requests'] = []): LibraryRows => ({ books, requests, reads: [], members })

const all = rowsOf(
  [
    book({ id: 1, title: '고래', owner_id: 'kong', holder_id: 'kong', status: 'READY_TO_PASS', pass_to_id: 'bori' }),
    book({ id: 2, title: '궤도', owner_id: 'momo', holder_id: 'bori', status: 'READY_TO_PASS', pass_to_id: 'momo' }),
    book({ id: 3, title: '읽는책', owner_id: 'momo', holder_id: 'bori', status: 'READING' }),
    book({ id: 4, title: '보관책', owner_id: 'momo', holder_id: 'bori', status: 'HOLDING' }),
    book({ id: 5, title: '신청책', owner_id: 'tofu', holder_id: 'tofu', status: 'READING' }),
  ],
  [req(5, 'tofu', 1), req(5, 'kong', 2), req(5, 'bori', 3)],
)

const shipping = { recipientName: '김모모', phone: '010-0000-0000', address: '서울시 가짜구 1', addressDetail: null }

let qc: QueryClient
function setup() {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
const headings = () => screen.getAllByRole('heading', { level: 2 }).map((e) => e.firstElementChild?.textContent)

beforeEach(() => {
  h.fetchMe.mockReset().mockResolvedValue({ id: 'bori', displayName: '보리', role: 'member', status: 'active', onboardedAt: 'x', pushTestedAt: null })
  h.fetchLibrary.mockReset().mockResolvedValue(buildLibrary(all))
  h.fetchShippingOf.mockReset().mockResolvedValue(new Map([['momo', shipping]]))
})

describe('Home', () => {
  it('loading: 불러오는 동안 할 일 글자 대신 인사말 자리만 (번쩍임 없음)', async () => {
    h.fetchLibrary.mockReturnValue(new Promise(() => {}))
    setup()
    const h1 = await screen.findByTestId('greeting-placeholder')
    expect(h1).toHaveAccessibleName(t('home.title'))
    expect(h1.querySelector('[aria-hidden="true"]')).not.toBeNull()
    expect(screen.queryByText(t('home.title'), { selector: 'h1' })).toBeNull()
  })

  it('sections-order: 받을 → 보낼 → 읽는 → 신청 → 보관(맨 아래) 순서 (시안 v1.1)', async () => {
    setup()
    await screen.findByRole('link', { name: '고래' })
    expect(headings()).toEqual([
      t('home.receive.title'), t('home.send.title'), t('home.reading.title'), t('home.waiting.title'), t('home.holding.title'),
    ])
  })

  it('only-filled-sections: 받을 책만 있으면 그 칸만, 빈 상태 문구 없음', async () => {
    h.fetchLibrary.mockResolvedValue(buildLibrary(rowsOf([all.books[0] as B])))
    setup()
    await screen.findByRole('link', { name: '고래' })
    expect(headings()).toEqual([t('home.receive.title')])
    expect(screen.queryByText(t('home.empty'))).toBeNull()
  })

  it('receive-group: 보내는 사람 제목, [받았어요] 하나, [더보기] 없음', async () => {
    setup()
    await screen.findByRole('link', { name: '고래' })
    expect(screen.getByText(t('home.receive.from', { from: '콩이', fromSubj: withSubject('콩이') }))).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: t('book.action.receive') })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: t('book.action.more') })).toBeNull()
  })

  it('send-group: 받는 사람 배송 정보와 [보냈어요]', async () => {
    setup()
    await screen.findByRole('link', { name: '궤도' })
    expect(screen.getByText(t('home.send.to', { to: '모모' }))).toBeInTheDocument()
    expect(await screen.findByText('김모모')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('book.action.send') })).toBeInTheDocument()
    expect(screen.queryByText(t('home.send.wait', { to: '모모', toSubj: withSubject('모모') }))).toBeNull()
    expect(screen.getByRole('button', { name: t('home.copyAddress') })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: t('book.action.finish') })).toHaveLength(1) // 읽는 책 칸의 것뿐
  })

  it('send-to-owner: RETURNING 이면 주인에게 돌려주기', async () => {
    h.fetchLibrary.mockResolvedValue(
      buildLibrary(rowsOf([book({ id: 2, title: '궤도', owner_id: 'kong', holder_id: 'bori', status: 'RETURNING', pass_to_id: 'kong' })])),
    )
    setup()
    await screen.findByRole('link', { name: '궤도' })
    expect(screen.getByText(t('home.send.toOwner', { to: '콩이' }))).toBeInTheDocument()
  })

  it('send-no-address: 배송 정보가 없으면 안내 문구', async () => {
    h.fetchShippingOf.mockResolvedValue(new Map())
    setup()
    expect(await screen.findByText(t('home.noAddress', { name: '모모', nameSubj: withSubject('모모') }))).toBeInTheDocument()
  })

  it('send-shipping-loading: 불러오는 중에는 주소 없음 문구를 내지 않는다', async () => {
    h.fetchShippingOf.mockReturnValue(new Promise(() => {}))
    setup()
    await screen.findByRole('link', { name: '궤도' })
    expect(screen.queryByText(t('home.noAddress', { name: '모모', nameSubj: withSubject('모모') }))).toBeNull()
    expect(screen.getByText(t('common.loading'))).toBeInTheDocument()
  })

  it('send-shipping-failed: 실패하면 주소 없음 문구 대신 다시 시도', async () => {
    h.fetchShippingOf.mockRejectedValue(new Error('x'))
    setup()
    await screen.findByRole('link', { name: '궤도' })
    expect(await screen.findByText(t('error.unknown'))).toBeInTheDocument()
    expect(screen.queryByText(t('home.noAddress', { name: '모모', nameSubj: withSubject('모모') }))).toBeNull()
    expect(screen.getByRole('button', { name: t('common.retry') })).toBeInTheDocument()
  })

  it('reading: [다 읽었어요] 하나', async () => {
    h.fetchLibrary.mockResolvedValue(buildLibrary(rowsOf([all.books[2] as B])))
    setup()
    await screen.findByRole('link', { name: '읽는책' })
    expect(screen.getAllByRole('button', { name: t('book.action.finish') })).toHaveLength(1)
  })

  it('waiting-position: N번째 뱃지', async () => {
    setup()
    expect(await screen.findByText(t('home.waiting.badge', { n: 2 }))).toBeInTheDocument()
  })

  it('empty-state: 할 일 없음 → 안내 + 책장 링크', async () => {
    h.fetchLibrary.mockResolvedValue(buildLibrary(rowsOf([])))
    setup()
    expect(await screen.findByText(t('home.empty'))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: t('home.openShelf') })).toHaveAttribute('href', '/shelf')
  })

  it('title-links-detail: 책 제목은 상세 링크', async () => {
    setup()
    expect(await screen.findByRole('link', { name: '고래' })).toHaveAttribute('href', '/books/1')
  })

  it('admin-check-link: 홈에는 없다 (관리자도)', async () => {
    setup()
    await screen.findByRole('link', { name: '고래' })
    expect(screen.queryByRole('link', { name: t('home.openCheck') })).toBeNull()
    h.fetchMe.mockResolvedValue({ id: 'bori', displayName: '보리', role: 'admin', status: 'active', onboardedAt: 'x', pushTestedAt: null })
    await act(() => qc.invalidateQueries())
    await act(() => qc.invalidateQueries())
    // 관리자여도 홈에는 없다 (나 화면 관리 도구 아래로 옮김)
    expect(screen.queryByRole('link', { name: t('home.openCheck') })).toBeNull()
  })

  it('unknown-member: 모르는 보유자도 깨지지 않는다', async () => {
    h.fetchLibrary.mockResolvedValue(
      buildLibrary(rowsOf([book({ id: 1, title: '고래', owner_id: 'ghost', holder_id: 'ghost', status: 'READY_TO_PASS', pass_to_id: 'bori' })])),
    )
    setup()
    const name = t('member.unknown')
    expect(await screen.findByText(t('home.receive.from', { from: name, fromSubj: withSubject(name) }))).toBeInTheDocument()
  })

  it('receive-removes-card: 캐시가 바뀌면 카드가 사라진다', async () => {
    setup()
    await screen.findByRole('link', { name: '고래' })
    const after = rowsOf([book({ id: 1, title: '고래', owner_id: 'kong', holder_id: 'bori', status: 'READING' })])
    act(() => qc.setQueryData(qk.library, buildLibrary(after)))
    await waitFor(() => expect(screen.queryByText(t('home.receive.title'))).toBeNull())
    expect(within(screen.getByRole('main')).getByText(t('home.reading.title'))).toBeInTheDocument()
  })

  it('v11-greeting: 날짜 + "보리, 오늘 할 일 N개" (받을 묶음1 + 보낼 묶음1 + 읽는 책1 = 3)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-16T03:00:00Z'))
    try {
      setup()
      const text = t('home.greeting', { name: '보리' }).replace('{n}', '3')
      await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(text))
      expect(screen.getByText(formatSeoulFullDate(new Date('2026-12-16T03:00:00Z'), currentLocale()))).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('v11-receive-line: 아직 출발 전, 보내는 사람 얼굴 동그라미', async () => {
    setup()
    await screen.findByRole('link', { name: '고래' })
    expect(screen.getByText(t('home.receive.notSent'))).toBeInTheDocument()
    expect(screen.getAllByTestId('avatar').length).toBeGreaterThan(0)
  })

  it('v11-send-count: 보낼 묶음에 권수', async () => {
    setup()
    await screen.findByRole('link', { name: '궤도' })
    expect(screen.getByText(t('home.send.count', { n: 1 }))).toBeInTheDocument()
  })

  it('v11-reading-next: 다음 차례 이름, 없으면 안내 + 보관 안내(남의 책)', async () => {
    h.fetchLibrary.mockResolvedValue(
      buildLibrary(
        rowsOf(
          [
            book({ id: 3, title: '읽는책', owner_id: 'momo', holder_id: 'bori', status: 'READING' }),
            book({ id: 6, title: '대기있음', owner_id: 'momo', holder_id: 'bori', status: 'READING' }),
          ],
          [req(6, 'tofu', 1)],
        ),
      ),
    )
    setup()
    await screen.findByRole('link', { name: '읽는책' })
    expect(screen.getByText(t('home.reading.noNext'))).toBeInTheDocument()
    expect(screen.getByText(t('home.reading.keepHint'))).toBeInTheDocument()
    expect(screen.getByText('두부')).toBeInTheDocument()
    expect(screen.getAllByText(t('home.reading.next'), { exact: false })).toHaveLength(1)
  })

  it('v11-reading-own: 내 책이면 보관 안내 없음', async () => {
    h.fetchLibrary.mockResolvedValue(buildLibrary(rowsOf([book({ id: 3, title: '내가읽는', owner_id: 'bori', holder_id: 'bori', status: 'READING' })])))
    setup()
    await screen.findByRole('link', { name: '내가읽는' })
    expect(screen.queryByText(t('home.reading.keepHint'))).toBeNull()
  })

  it('v11-resting: 남이 보관 중인 내 책 + [돌려받기]', async () => {
    h.fetchLibrary.mockResolvedValue(buildLibrary(rowsOf([book({ id: 7, title: '쉬는책', owner_id: 'bori', holder_id: 'momo', status: 'HOLDING' })])))
    setup()
    await screen.findByRole('link', { name: '쉬는책' })
    expect(headings()).toEqual([t('home.resting.title')])
    expect(screen.getByText(t('home.resting.line', { holder: '모모', holderSubj: withSubject('모모') }))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('book.action.reclaim') })).toBeInTheDocument()
    expect(screen.queryByText(t('home.empty'))).toBeNull()
  })

  it('v11-keeping-only: 보관 중인 책만 있으면 그 목록 + 할 일 없음 카드', async () => {
    h.fetchLibrary.mockResolvedValue(buildLibrary(rowsOf([all.books[3] as B])))
    setup()
    await screen.findByRole('link', { name: '보관책' })
    expect(headings()).toEqual([t('home.holding.title')])
    expect(screen.getByText(t('home.empty'))).toBeInTheDocument()
    expect(screen.getByText(t('home.emptyBody'))).toBeInTheDocument()
  })

  it('send-click: [보냈어요]는 그 사람에게 안 보낸 책을 한 번에', async () => {
    h.markSent.mockReset().mockResolvedValue(undefined)
    h.fetchLibrary.mockResolvedValue(
      buildLibrary(
        rowsOf(
          [
            book({ id: 2, title: '궤도', owner_id: 'tofu', holder_id: 'bori', status: 'READY_TO_PASS', pass_to_id: 'momo' }),
            book({ id: 8, title: '바다', owner_id: 'tofu', holder_id: 'bori', status: 'READY_TO_PASS', pass_to_id: 'momo' }),
          ],
          [req(2, 'momo', 1), req(8, 'momo', 1)],
        ),
      ),
    )
    setup()
    const btn = await screen.findByRole('button', { name: t('book.action.send') })
    act(() => btn.click())
    await waitFor(() => expect(h.markSent).toHaveBeenCalledWith([2, 8], 'momo'))
  })

  it('sent-group: 다 보낸 묶음은 버튼·주소 없이 보낸 표시와 끝 안내', async () => {
    h.fetchLibrary.mockResolvedValue(
      buildLibrary(rowsOf([book({ id: 2, title: '궤도', owner_id: 'tofu', holder_id: 'bori', status: 'IN_TRANSIT', pass_to_id: 'momo' })], [req(2, 'momo', 1)])),
    )
    setup()
    await screen.findByRole('link', { name: '궤도' })
    expect(screen.queryByRole('button', { name: t('book.action.send') })).toBeNull()
    expect(screen.getByText(t('home.send.sentLine', { to: '모모', toSubj: withSubject('모모') }))).toBeInTheDocument()
    expect(screen.getByText(t('home.send.wait', { to: '모모', toSubj: withSubject('모모') }))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('home.copyAddress') })).toBeNull()
  })

  it('receive-sent: 보낸 책을 받을 사람에게는 "보냈대요"', async () => {
    h.fetchLibrary.mockResolvedValue(
      buildLibrary(rowsOf([book({ id: 1, title: '고래', owner_id: 'kong', holder_id: 'kong', status: 'IN_TRANSIT', pass_to_id: 'bori' })], [req(1, 'bori', 1)])),
    )
    setup()
    await screen.findByRole('link', { name: '고래' })
    expect(screen.getByText(t('home.receive.sent'))).toBeInTheDocument()
  })

  it('receive-all: 같은 사람에게서 여러 권이면 [모두 받았어요] 하나로 한 번에', async () => {
    h.markReceived.mockReset().mockResolvedValue(undefined)
    h.fetchLibrary.mockResolvedValue(
      buildLibrary(
        rowsOf(
          [
            book({ id: 1, title: '고래', owner_id: 'kong', holder_id: 'kong', status: 'READY_TO_PASS', pass_to_id: 'bori' }),
            book({ id: 9, title: '숲', owner_id: 'kong', holder_id: 'kong', status: 'IN_TRANSIT', pass_to_id: 'bori' }),
          ],
          [req(1, 'bori', 1), req(9, 'bori', 1)],
        ),
      ),
    )
    setup()
    const btn = await screen.findByRole('button', { name: t('home.receive.all') })
    expect(screen.queryByRole('button', { name: t('book.action.receive') })).toBeNull()
    act(() => btn.click())
    await waitFor(() => expect(h.markReceived).toHaveBeenCalledWith([1, 9]))
  })

  it('recap-card: 12월이고 올해 읽은 책이 있으면 결산 카드 → 누르면 스토리', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-16T03:00:00Z'))
    try {
      h.fetchReceiveCount.mockReset().mockResolvedValue(4)
      const rows = rowsOf([all.books[2] as B])
      rows.reads = [{ book_id: 3, member_id: 'bori', via: 'CIRCULATION', finished_at: '2026-06-01T00:00:00Z', finished_at_edited: false }]
      h.fetchLibrary.mockResolvedValue(buildLibrary(rows))
      setup()
      const card = await screen.findByRole('button', { name: new RegExp(t('home.recap.only')) })
      act(() => card.click())
      expect(await screen.findByRole('dialog', { name: t('recap.label', { year: '2026' }) })).toBeInTheDocument()
      await waitFor(() => expect(h.fetchReceiveCount).toHaveBeenCalledWith('2026'))
    } finally {
      vi.useRealTimers()
    }
  })

  it('recap-card-hidden: 12월이 아니면 카드 없음', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-16T03:00:00Z'))
    try {
      const rows = rowsOf([all.books[2] as B])
      rows.reads = [{ book_id: 3, member_id: 'momo', via: 'CIRCULATION', finished_at: '2026-06-01T00:00:00Z', finished_at_edited: false }]
      h.fetchLibrary.mockResolvedValue(buildLibrary(rows))
      setup()
      await screen.findByRole('link', { name: '읽는책' })
      expect(screen.queryByRole('button', { name: new RegExp(t('home.recap.only')) })).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('load-failed: 불러오기 실패 → 문구와 다시 시도', async () => {
    h.fetchLibrary.mockRejectedValue(new Error('x'))
    setup()
    expect(await screen.findByText(t('home.loadFailed'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('common.retry') })).toBeInTheDocument()
  })
})
