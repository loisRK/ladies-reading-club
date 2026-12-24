import { describe, expect, it } from 'vitest'
import { buildLibrary, type LibraryRows } from './library'

type B = LibraryRows['books'][number]
const book = (over: Partial<B> & { id: number }): B => ({
  author: null,
  cover_url: null,
  created_at: '2026-12-01T00:00:00Z',
  created_by: 'bori',
  description: null,
  enrich_attempts: 0,
  enrich_last_error: null, state_since: '2026-12-01T00:00:00Z',
  enrich_tried_at: null,
  enriched_at: null,
  holder_id: 'bori',
  isbn: null,
  kdc_code: null,
  metadata_raw: null,
  metadata_source: null,
  owner_id: 'bori',
  page_count: null,
  pass_to_id: null,
  pub_date: null,
  publisher: null,
  status: 'AT_HOME',
  title: `책${over.id}`,
  updated_at: '2026-12-01T00:00:00Z',
  ...over,
})
const members = [
  { id: 'bori', display_name: '보리', status: 'active' as const },
  { id: 'momo', display_name: '모모', status: 'active' as const },
]
const rows = (over: Partial<LibraryRows>): LibraryRows => ({ books: [], requests: [], reads: [], members, ...over })

describe('buildLibrary', () => {
  it('queue-order: priority 우선, 같으면 requested_at', () => {
    const lib = buildLibrary(
      rows({
        books: [book({ id: 1 })],
        requests: [
          { book_id: 1, member_id: 'c', priority: 2, requested_at: '2026-12-01T00:00:00Z' },
          { book_id: 1, member_id: 'b', priority: 1, requested_at: '2026-12-03T00:00:00Z' },
          { book_id: 1, member_id: 'a', priority: 1, requested_at: '2026-12-02T00:00:00Z' },
        ],
      }),
    )
    expect(lib.byId.get(1)?.state.queue).toEqual(['a', 'b', 'c'])
  })

  it('page-count: books.page_count 가 pageCount 로 간다', () => {
    const lib = buildLibrary(rows({ books: [book({ id: 1, page_count: 320 }), book({ id: 2 })] }))
    expect(lib.byId.get(1)?.pageCount).toBe(320)
    expect(lib.byId.get(2)?.pageCount).toBeNull()
  })

  it('other-books: 같은 ISBN 두 권이 서로의 otherBooks 에 들어가고, 그들의 otherBooks 는 비어 있다', () => {
    const lib = buildLibrary(
      rows({
        books: [book({ id: 1, isbn: 'X' }), book({ id: 2, isbn: 'X', owner_id: 'momo', holder_id: 'momo' }), book({ id: 3 })],
      }),
    )
    const a = lib.byId.get(1)?.state
    expect(a?.otherBooks.map((o) => o.book.owner)).toEqual(['momo'])
    expect(a?.otherBooks.every((o) => o.otherBooks.length === 0)).toBe(true)
    expect(lib.byId.get(2)?.state.otherBooks.map((o) => o.book.holder)).toContain('bori')
  })

  it('sorted-newest-first: createdAt 내림차순', () => {
    const lib = buildLibrary(
      rows({
        books: [
          book({ id: 1, created_at: '2026-12-01T00:00:00Z' }),
          book({ id: 2, created_at: '2026-12-03T00:00:00Z' }),
          book({ id: 3, created_at: '2026-12-02T00:00:00Z' }),
        ],
      }),
    )
    expect(lib.books.map((b) => b.id)).toEqual([2, 3, 1])
  })

  it('reads-sorted: finishedAt 오름차순, readers 는 member→via', () => {
    const lib = buildLibrary(
      rows({
        books: [book({ id: 1 })],
        reads: [
          { book_id: 1, member_id: 'momo', via: 'CIRCULATION', finished_at: '2026-12-05', finished_at_edited: false },
          { book_id: 1, member_id: 'bori', via: 'SEPARATE', finished_at: '2026-12-02', finished_at_edited: false },
        ],
      }),
    )
    const b = lib.byId.get(1)
    expect(b?.reads.map((r) => r.member)).toEqual(['bori', 'momo'])
    expect(b?.reads[0]).toEqual({ member: 'bori', via: 'SEPARATE', finishedAt: '2026-12-02' })
    expect(b?.state.readers).toEqual({ bori: 'SEPARATE', momo: 'CIRCULATION' })
  })

  it('unknown-member-name: 없는 id 는 null', () => {
    const lib = buildLibrary(rows({ books: [book({ id: 1 })] }))
    expect(lib.name('bori')).toBe('보리')
    expect(lib.name('ghost')).toBeNull()
  })

  it('책 필드를 옮기고 BookCore 를 만든다', () => {
    const lib = buildLibrary(
      rows({
        books: [book({ id: 1, title: 'T', author: 'A', publisher: 'P', cover_url: 'u', status: 'READING', holder_id: 'momo', pass_to_id: 'bori', isbn: '9' })],
      }),
    )
    expect(lib.byId.get(1)).toMatchObject({ title: 'T', author: 'A', publisher: 'P', coverUrl: 'u', kdcCode: null })
    expect(lib.byId.get(1)?.state.book).toEqual({ status: 'READING', owner: 'bori', holder: 'momo', passTo: 'bori', isbn: '9' })
  })

  it('activeMembers: active 만, 이름순', () => {
    const lib = buildLibrary(
      rows({
        members: [
          { id: 'tofu', display_name: '두부', status: 'active' },
          { id: 'kong', display_name: '콩이', status: 'pending' },
          { id: 'bori', display_name: '보리', status: 'active' },
          { id: 'bam', display_name: '밤톨', status: 'removed' },
        ],
      }),
    )
    expect(lib.activeMembers).toEqual([
      { id: 'tofu', name: '두부' },
      { id: 'bori', name: '보리' },
    ])
  })
})
