import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildLibrary, type LibraryRows } from '../domain/library'
import type { FoundBook } from '../domain/register'
import { t } from '../i18n'

const h = vi.hoisted(() => ({ searchBooks: vi.fn(), fillBookInfo: vi.fn(), fetchLibrary: vi.fn() }))
vi.mock('../lib/bookSearch', () => ({ searchBooks: h.searchBooks }))
vi.mock('../lib/books', () => ({ fillBookInfo: h.fillBookInfo }))
vi.mock('../lib/library', async (orig) => ({ ...(await orig<typeof import('../lib/library')>()), fetchLibrary: h.fetchLibrary }))

const { FindInfoPanel } = await import('./FindInfoPanel')
const { RpcError } = await import('../lib/rpc')

type B = LibraryRows['books'][number]
const row: B = {
  author: '천명관', cover_url: null, created_at: '2026-12-01T00:00:00Z', created_by: 'bori', description: null,
  enrich_attempts: 0, enrich_last_error: null, state_since: '2026-12-01T00:00:00Z', enrich_tried_at: null, enriched_at: null, holder_id: 'bori', isbn: null, kdc_code: null, metadata_raw: null, metadata_source: null,
  owner_id: 'bori', page_count: null, pass_to_id: null, pub_date: null, publisher: null, status: 'AT_HOME',
  title: '고래', updated_at: '2026-12-01T00:00:00Z', id: 1,
}
const lib = buildLibrary({ books: [row], requests: [], reads: [], members: [{ id: 'bori', display_name: '보리', status: 'active' }] })
const found = (o: Partial<FoundBook>): FoundBook => ({ isbn13: null, title: '고래', author: '천명관', publisher: '문학동네', coverUrl: null, pubYear: '2004', ...o })

function setup(onDone = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const book = lib.byId.get(1)
  if (!book) throw new Error('no book')
  render(
    <QueryClientProvider client={qc}>
      <FindInfoPanel book={book} onDone={onDone} onCancel={vi.fn()} />
    </QueryClientProvider>,
  )
  return onDone
}

beforeEach(() => {
  h.fetchLibrary.mockReset().mockResolvedValue(lib)
  h.fillBookInfo.mockReset().mockResolvedValue(undefined)
  h.searchBooks.mockReset().mockResolvedValue([
    found({ isbn13: '9788982819278', coverUrl: 'https://example.com/w.jpg' }),
    found({ isbn13: null, title: 'ISBN 없는 판' }),
  ])
})

describe('FindInfoPanel', () => {
  it('제목·저자를 함께 넣어 찾고, ISBN 없는 결과는 보이지 않는다', async () => {
    setup()
    expect(await screen.findByRole('button', { name: /고래/ })).toBeInTheDocument()
    expect(h.searchBooks).toHaveBeenCalledWith('고래 천명관')
    expect(screen.queryByText('ISBN 없는 판')).toBeNull()
  })

  it('고르면 ISBN·출판사·표지를 채우고 끝', async () => {
    const onDone = setup()
    fireEvent.click(await screen.findByRole('button', { name: /고래/ }))
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(h.fillBookInfo).toHaveBeenCalledWith(1, expect.objectContaining({ isbn13: '9788982819278', publisher: '문학동네', coverUrl: 'https://example.com/w.jpg' }))
  })

  it('맞는 책이 없으면 직접 고치라는 안내', async () => {
    h.searchBooks.mockResolvedValue([found({ isbn13: null })])
    setup()
    expect(await screen.findByText(t('book.findInfo.none'))).toBeInTheDocument()
  })

  it('실패하면 이유를 보여 주고 끝나지 않는다', async () => {
    h.fillBookInfo.mockRejectedValue(new RpcError('error.hasIsbn'))
    const onDone = setup()
    fireEvent.click(await screen.findByRole('button', { name: /고래/ }))
    expect(await screen.findByText(t('error.hasIsbn'))).toBeInTheDocument()
    expect(onDone).not.toHaveBeenCalled()
  })
})
