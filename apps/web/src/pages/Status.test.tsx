import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildLibrary, type LibraryRows } from '../domain/library'
import { t } from '../i18n'

const h = vi.hoisted(() => ({ fetchMe: vi.fn(), fetchLibrary: vi.fn() }))
vi.mock('../lib/members', async (orig) => ({ ...(await orig<typeof import('../lib/members')>()), fetchMe: h.fetchMe }))
vi.mock('../lib/library', async (orig) => ({ ...(await orig<typeof import('../lib/library')>()), fetchLibrary: h.fetchLibrary }))

const { Status } = await import('./Status')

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

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Status />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  h.fetchMe.mockReset().mockResolvedValue({ id: 'bori', displayName: '보리', role: 'member', status: 'active', onboardedAt: 'x', pushTestedAt: null })
  h.fetchLibrary.mockReset().mockResolvedValue(
    buildLibrary({
      books: [
        book({ id: 1, title: '궤도' }),
        book({ id: 2, title: '고래', owner_id: 'momo', holder_id: 'momo', status: 'READING' }),
      ],
      requests: [{ book_id: 2, member_id: 'bori', priority: 1, requested_at: 'x' }],
      reads: [{ book_id: 1, member_id: 'momo', via: 'SEPARATE', finished_at: '2026-12-05T00:00:00Z', finished_at_edited: false }],
      members,
    }),
  )
})

describe('Status', () => {
  it('숫자 3개와 책 × 사람 표 (칸 표시·읽음 n/m)', async () => {
    setup()
    const row = (await screen.findByRole('link', { name: /궤도/ })).closest('tr') as HTMLElement
    expect(screen.getByText(t('status.stat.circulating'))).toBeInTheDocument()
    // 숫자는 이름 위에 고정 (뒤집힌 배치로 숫자가 밀려 올라가지 않음)
    for (const k of ['circulating', 'toHandOver', 'month']) {
      const box = screen.getByTestId(`stat-${k}`)
      expect(box.className).not.toContain('flex-col-reverse')
      expect(box.className).toContain('justify-start')
      expect(box.querySelector('dd')?.className).toContain('order-1')
    }
    expect(screen.getByRole('radio', { name: t('status.view.grid') })).toBeChecked()
    expect(within(row).getByText(t('status.cell.home'))).toBeInTheDocument()
    expect(within(row).getByText(t('status.cell.separate'))).toBeInTheDocument()
    expect(within(row).getByText('1/2')).toBeInTheDocument()
    const whale = screen.getByRole('link', { name: /고래/ }).closest('tr') as HTMLElement
    expect(within(whale).getByText(`${t('status.cell.queue')} 1`)).toBeInTheDocument()
    // 순번 숫자는 표시와 한 줄로 붙어 있다 (위첨자·줄바꿈 없음)
    const mark = within(whale).getByText('⏳', { exact: false })
    expect(mark.className).toContain('whitespace-nowrap')
    expect(mark.querySelector('sup')).toBeNull()
  })

  it('pagination: 10권씩, 이전·다음', async () => {
    h.fetchLibrary.mockResolvedValue(
      buildLibrary({ books: Array.from({ length: 12 }, (_, i) => book({ id: i + 1, title: `책${i + 1}`, created_at: `2026-12-${String(i + 1).padStart(2, '0')}T00:00:00Z` })), requests: [], reads: [], members }),
    )
    setup()
    await screen.findAllByRole('row')
    const bodyRows = () => document.querySelectorAll('tbody tr')
    expect(bodyRows()).toHaveLength(10)
    expect(screen.getByText(t('status.page', { n: 1, total: 2 }))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('status.prev') })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: t('status.next') }))
    expect(bodyRows()).toHaveLength(2)
    expect(screen.getByRole('button', { name: t('status.next') })).toBeDisabled()
  })

  it('10권 이하면 쪽 넘김 없음', async () => {
    setup()
    await screen.findByRole('link', { name: /궤도/ })
    expect(screen.queryByRole('button', { name: t('status.next') })).toBeNull()
  })

  it('사람별: 누르면 펼쳐져 기다리는 책 순번이 보인다', async () => {
    setup()
    await screen.findByRole('link', { name: /궤도/ })
    fireEvent.click(screen.getByRole('radio', { name: t('status.view.people') }))
    const bori = screen.getByRole('button', { name: /보리/ })
    expect(bori).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(bori)
    expect(bori).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(/⏳ 고래/)).toBeInTheDocument()
  })

  it('책별: 책마다 거쳐 간 사람과 읽음 n/m', async () => {
    setup()
    await screen.findByRole('link', { name: /궤도/ })
    fireEvent.click(screen.getByRole('radio', { name: t('status.view.books') }))
    const orbit = screen.getByRole('link', { name: /궤도/ })
    expect(within(orbit).getByText(t('status.book.line', { owner: '보리', n: 2 }))).toBeInTheDocument()
    expect(within(orbit).getByText('1/2')).toBeInTheDocument()
  })
})
