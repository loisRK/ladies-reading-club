import type { Database } from '../lib/database.types'
import type { BookState, MemberId, ReadVia } from './types'

type Row<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row']
export type BookRow = Row<'books'>
export type RequestRow = Row<'requests'>
export type ReadRow = Row<'reads'>

export type LibraryRows = {
  /** ARCHIVED 제외 */
  books: BookRow[]
  requests: RequestRow[]
  reads: ReadRow[]
  members: { id: string; display_name: string; status: Database['public']['Enums']['member_status'] }[]
}

export type ReadInfo = { member: MemberId; via: ReadVia; finishedAt: string }

export type LibraryBook = {
  id: number
  title: string
  author: string | null
  publisher: string | null
  coverUrl: string | null
  pageCount: number | null
  kdcCode: string | null
  createdAt: string
  state: BookState
  /** finishedAt 오름차순 */
  reads: ReadInfo[]
}

export type Library = {
  /** createdAt 내림차순 */
  books: LibraryBook[]
  byId: Map<number, LibraryBook>
  /** 모르는 멤버면 null */
  name: (m: MemberId) => string | null
  /** 활성 멤버, 이름순 */
  activeMembers: { id: string; name: string }[]
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

function group<T>(items: T[], key: (t: T) => number): Map<number, T[]> {
  const m = new Map<number, T[]>()
  for (const i of items) {
    const k = key(i)
    const list = m.get(k)
    if (list) list.push(i)
    else m.set(k, [i])
  }
  return m
}

export function buildLibrary(rows: LibraryRows): Library {
  const reqs = group(rows.requests, (r) => r.book_id)
  const reads = group(rows.reads, (r) => r.book_id)

  const baseState = (b: BookRow): BookState => {
    const queue = [...(reqs.get(b.id) ?? [])]
      .sort((x, y) => x.priority - y.priority || cmp(x.requested_at, y.requested_at))
      .map((r) => r.member_id)
    const readers: Record<MemberId, ReadVia> = {}
    for (const r of reads.get(b.id) ?? []) readers[r.member_id] = r.via
    return {
      book: { status: b.status, owner: b.owner_id, holder: b.holder_id, passTo: b.pass_to_id, isbn: b.isbn },
      queue,
      readers,
      otherBooks: [],
    }
  }

  const bases = new Map(rows.books.map((b) => [b.id, baseState(b)]))

  const books: LibraryBook[] = [...rows.books]
    .sort((a, b) => cmp(b.created_at, a.created_at))
    .map((b) => {
      const base = bases.get(b.id) as BookState
      const otherBooks = rows.books.filter((o) => o.id !== b.id && o.isbn !== null && o.isbn === b.isbn).map((o) => bases.get(o.id) as BookState)
      return {
        id: b.id,
        title: b.title,
        author: b.author,
        publisher: b.publisher,
        coverUrl: b.cover_url,
        pageCount: b.page_count,
        kdcCode: b.kdc_code,
        createdAt: b.created_at,
        state: { ...base, otherBooks },
        reads: [...(reads.get(b.id) ?? [])]
          .sort((x, y) => cmp(x.finished_at, y.finished_at))
          .map((r) => ({ member: r.member_id, via: r.via, finishedAt: r.finished_at })),
      }
    })

  const names = new Map(rows.members.map((m) => [m.id, m.display_name]))
  const activeMembers = rows.members
    .filter((m) => m.status === 'active')
    .map((m) => ({ id: m.id, name: m.display_name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  return { books, byId: new Map(books.map((b) => [b.id, b])), name: (m) => names.get(m) ?? null, activeMembers }
}
