import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildLibrary, type LibraryRows } from '../domain/library'
import { t } from '../i18n'

const h = vi.hoisted(() => ({ fetchMe: vi.fn(), fetchMyShipping: vi.fn(), clearShipping: vi.fn(), fetchLibrary: vi.fn() }))
vi.mock('../lib/members', async (orig) => ({
  ...(await orig<typeof import('../lib/members')>()),
  fetchMe: h.fetchMe,
  fetchMyShipping: h.fetchMyShipping,
  clearShipping: h.clearShipping,
}))
vi.mock('../lib/library', async (orig) => ({ ...(await orig<typeof import('../lib/library')>()), fetchLibrary: h.fetchLibrary }))
vi.mock('../components/PushControls', () => ({ PushControls: () => <div data-testid="push-controls" /> }))
vi.mock('../lib/auth', () => ({ signOut: vi.fn().mockResolvedValue(undefined) }))
vi.mock('./Admin', () => ({ AdminPanel: () => <div data-testid="admin-panel" /> }))

const { Me } = await import('./Me')
const { RpcError } = await import('../lib/members')

const shipping = { recipientName: '보리', phone: '010-1234-5678', address: '서울 마포구 ○○로 12', addressDetail: '101호' }
const me = (role: 'member' | 'admin') => ({
  id: 'u1', displayName: '보리', role, status: 'active', onboardedAt: 'x', pushTestedAt: null,
})

type B = LibraryRows['books'][number]
const book = (id: number): B => ({
  author: null, cover_url: null, created_at: '2026-12-01T00:00:00Z', created_by: 'u1', description: null,
  enrich_attempts: 0, enrich_last_error: null, state_since: '2026-12-01T00:00:00Z', enrich_tried_at: null, enriched_at: null, holder_id: 'u1', isbn: null, kdc_code: null, metadata_raw: null, metadata_source: null,
  owner_id: 'u1', page_count: null, pass_to_id: null, pub_date: null, publisher: null, status: 'AT_HOME',
  title: `책${id}`, updated_at: '2026-12-01T00:00:00Z', id,
})
const read = (bookId: number, member: string, finishedAt: string) =>
  ({ book_id: bookId, member_id: member, via: 'CIRCULATION', finished_at: finishedAt, finished_at_edited: false }) as LibraryRows['reads'][number]
const members = [
  { id: 'u1', display_name: '보리', status: 'active' as const },
  { id: 'u2', display_name: '모모', status: 'active' as const },
]
const lib = (reads: LibraryRows['reads'], ids = [1, 2, 3]) =>
  buildLibrary({ books: ids.map(book), requests: [], reads, members })
const spineHrefs = () =>
  screen.queryAllByRole('link').map((l) => l.getAttribute('href')).filter((h) => h?.startsWith('/books/'))

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const spy = vi.spyOn(qc, 'invalidateQueries')
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Me />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { spy }
}

beforeEach(() => {
  h.fetchMe.mockReset().mockResolvedValue(me('member'))
  h.fetchMyShipping.mockReset().mockResolvedValue(shipping)
  h.clearShipping.mockReset().mockResolvedValue(undefined)
  h.fetchLibrary.mockReset().mockResolvedValue(lib([]))
})

describe('Me', () => {
  it('프로필 카드(이름·역할)와 알림 구역, 이름 칸은 닫혀 있다', async () => {
    setup()
    const card = await screen.findByTestId('profile-card')
    expect(within(card).getByText('보리')).toBeInTheDocument()
    expect(within(card).getByText(t('me.role.member'))).toBeInTheDocument()
    expect(screen.queryByLabelText(t('name.label'))).toBeNull()
    expect(screen.getByTestId('push-controls')).toBeInTheDocument()
  })

  it('[이름 바꾸기]를 누르면 이름 칸이 열리고 [취소]로 닫힌다', async () => {
    setup()
    fireEvent.click(await screen.findByRole('button', { name: t('me.rename') }))
    expect(screen.getByLabelText(t('name.label'))).toHaveValue('보리')
    fireEvent.click(within(screen.getByTestId('profile-card')).getByRole('button', { name: t('common.cancel') }))
    expect(screen.queryByLabelText(t('name.label'))).toBeNull()
  })

  it('배송 정보가 있으면 요약과 [고치기]/[지우기]', async () => {
    setup()
    expect(await screen.findByText(/보리/, { selector: '[data-testid="shipping-summary"] *' })).toBeInTheDocument()
    const s = screen.getByTestId('shipping-summary')
    expect(s).toHaveTextContent('010-1234-5678')
    expect(s).toHaveTextContent('서울 마포구 ○○로 12')
    expect(s).toHaveTextContent('101호')
    expect(screen.getByRole('button', { name: t('me.shipping.edit') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('me.shipping.clear') })).toBeInTheDocument()
  })

  it('배송 정보가 없으면 [입력하기]', async () => {
    h.fetchMyShipping.mockResolvedValue(null)
    setup()
    fireEvent.click(await screen.findByRole('button', { name: t('me.shipping.add') }))
    expect(screen.getByLabelText(t('shipping.recipient'))).toHaveValue('')
  })

  it('[고치기]는 저장된 값으로 채운 폼을 연다, [취소]로 닫는다', async () => {
    setup()
    fireEvent.click(await screen.findByRole('button', { name: t('me.shipping.edit') }))
    expect(screen.getByLabelText(t('shipping.phone'))).toHaveValue('010-1234-5678')
    fireEvent.click(screen.getByRole('button', { name: t('common.cancel') }))
    expect(screen.getByTestId('shipping-summary')).toBeInTheDocument()
  })

  it('배송 정보를 못 불러오면 안내 + 다시 해 보기, 빈 폼은 열지 않는다', async () => {
    h.fetchMyShipping.mockRejectedValueOnce(new RpcError('error.unknown'))
    setup()
    expect(await screen.findByText(t('error.unknown'))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('me.shipping.add') })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(t('shipping.recipient'))).not.toBeInTheDocument()
    h.fetchMyShipping.mockResolvedValue(shipping)
    fireEvent.click(screen.getByRole('button', { name: t('common.retry') }))
    expect(await screen.findByTestId('shipping-summary')).toBeInTheDocument()
  })

  it('[지우기]는 한 번 더 확인한 뒤에만 지운다', async () => {
    const { spy } = setup()
    fireEvent.click(await screen.findByRole('button', { name: t('me.shipping.clear') }))
    expect(h.clearShipping).not.toHaveBeenCalled()
    expect(screen.getByText(t('me.shipping.clearAsk'))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t('common.cancel') }))
    expect(h.clearShipping).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: t('me.shipping.clear') }))
    fireEvent.click(screen.getByRole('button', { name: t('me.shipping.clearConfirm') }))
    await waitFor(() => expect(h.clearShipping).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: ['shipping'] }))
  })

  it('지우기가 실패하면 이유를 보여 준다', async () => {
    h.clearShipping.mockRejectedValue(new RpcError('error.unknown'))
    setup()
    fireEvent.click(await screen.findByRole('button', { name: t('me.shipping.clear') }))
    fireEvent.click(screen.getByRole('button', { name: t('me.shipping.clearConfirm') }))
    expect(await screen.findByText(t('error.unknown'))).toBeInTheDocument()
  })

  it('관리 도구는 관리자에게만 보인다', async () => {
    setup()
    await screen.findByTestId('profile-card')
    expect(screen.queryByTestId('me-admin')).toBeNull()
    expect(screen.queryByRole('link', { name: t('home.openCheck') })).toBeNull()
  })

  it('관리자에게는 나 화면 안에 관리 도구와 "관리자에게만 보여요"', async () => {
    h.fetchMe.mockResolvedValue(me('admin'))
    setup()
    const admin = await screen.findByTestId('me-admin')
    expect(within(admin).getByText(t('me.adminOnly'))).toBeInTheDocument()
    expect(within(admin).getByTestId('admin-panel')).toBeInTheDocument()
    // 점검 화면 열기는 관리 도구 맨 아래
    expect(within(admin).getByRole('link', { name: t('home.openCheck') })).toHaveAttribute('href', '/check')
    expect(screen.getByText(t('me.role.admin'))).toBeInTheDocument()
  })

  it('로그아웃 버튼이 있다', async () => {
    setup()
    expect(await screen.findByRole('button', { name: t('entry.signOut') })).toBeInTheDocument()
  })

  describe('내 책장', () => {
    afterEach(() => vi.useRealTimers())

    it('프로필 카드 바로 아래, 알림 구역보다 위에 있다', async () => {
      setup()
      const shelf = await screen.findByRole('heading', { name: t('me.shelf.title') })
      const card = screen.getByTestId('profile-card')
      const push = screen.getByRole('heading', { name: t('push.title') })
      expect(card.compareDocumentPosition(shelf) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(shelf.compareDocumentPosition(push) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('내가 읽은 책만 완독일 오름차순으로, 올해/전체 권수와 함께', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-12-22T03:00:00Z'))
      h.fetchLibrary.mockResolvedValue(
        lib([
          read(1, 'u1', '2026-12-10T03:00:00Z'),
          read(2, 'u1', '2026-03-01T03:00:00Z'),
          read(3, 'u2', '2026-01-01T03:00:00Z'),
        ]),
      )
      setup()
      expect(await screen.findByText(t('me.shelf.count', { year: 2, total: 2 }))).toBeInTheDocument()
      expect(spineHrefs()).toEqual(['/books/2', '/books/1'])
    })

    it('읽은 책이 없으면 안내와 빈 선반', async () => {
      setup()
      expect(await screen.findByText(t('me.shelf.empty'))).toBeInTheDocument()
      expect(screen.getByText(t('me.shelf.count', { year: 0, total: 0 }))).toBeInTheDocument()
      expect(screen.getByTestId('shelf-board')).toBeInTheDocument()
      expect(spineHrefs()).toEqual([])
    })

    it('책 목록을 못 불러오면 내 책장만 빠지고 나머지는 그대로', async () => {
      h.fetchLibrary.mockRejectedValue(new Error('x'))
      setup()
      await screen.findByTestId('profile-card')
      await waitFor(() => expect(h.fetchLibrary).toHaveBeenCalled())
      expect(screen.queryByRole('heading', { name: t('me.shelf.title') })).not.toBeInTheDocument()
      expect(screen.getByTestId('push-controls')).toBeInTheDocument()
    })
  })
})
