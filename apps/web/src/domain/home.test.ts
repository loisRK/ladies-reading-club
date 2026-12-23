import { describe, expect, it } from 'vitest'
import cases from './scenarios/incoming-cases.json'
import { homeSections, incomingCount, isHomeEmpty, nextReader, queuePosition, todoCount } from './home'
import type { LibraryBook } from './library'
import type { BookStatus, ReadVia } from './types'

type Opts = {
  id: number
  status?: BookStatus
  owner?: string
  holder?: string
  passTo?: string | null
  queue?: string[]
  readers?: Record<string, ReadVia>
}
const mk = (o: Opts): LibraryBook => ({
  id: o.id,
  title: `책${o.id}`,
  author: null,
  publisher: null,
  coverUrl: null,
  pageCount: null, kdcCode: null,
  createdAt: '2026-12-01T00:00:00Z',
  state: {
    book: {
      status: o.status ?? 'AT_HOME',
      owner: o.owner ?? 'bori',
      holder: o.holder ?? o.owner ?? 'bori',
      passTo: o.passTo ?? null,
      isbn: null,
    },
    queue: o.queue ?? [],
    readers: o.readers ?? {},
    otherBooks: [],
  },
  reads: [],
})
const lib = (books: LibraryBook[]) => ({ books })
const ids = (bs: LibraryBook[]) => bs.map((b) => b.id)

describe('home', () => {
  it('incoming-statuses: 받을 책은 READY_TO_PASS·IN_TRANSIT·RETURNING', () => {
    const books = [
      mk({ id: 1, status: 'READY_TO_PASS', holder: 'momo', passTo: 'bori' }),
      mk({ id: 2, status: 'IN_TRANSIT', holder: 'momo', passTo: 'bori' }),
      mk({ id: 3, status: 'RETURNING', owner: 'bori', holder: 'momo', passTo: 'bori' }),
      mk({ id: 4, status: 'READING', holder: 'momo', passTo: 'bori' }),
    ]
    expect(incomingCount(lib(books), 'bori')).toBe(3)
  })

  it('incoming-grouped-by-holder: 보내는 사람별, 처음 나온 순서', () => {
    const books = [
      mk({ id: 1, status: 'READY_TO_PASS', holder: 'momo', passTo: 'bori' }),
      mk({ id: 2, status: 'READY_TO_PASS', holder: 'tofu', passTo: 'bori' }),
      mk({ id: 3, status: 'READY_TO_PASS', holder: 'momo', passTo: 'bori' }),
    ]
    const { incoming } = homeSections(lib(books), 'bori')
    expect(incoming).toHaveLength(2)
    expect(incoming[0]?.from).toBe('momo')
    expect(ids(incoming[0]?.books ?? [])).toEqual([1, 3])
    expect(incoming[1]?.from).toBe('tofu')
  })

  it('outgoing-grouped-by-receiver: RETURNING이면 toOwner', () => {
    const books = [
      mk({ id: 1, status: 'READY_TO_PASS', owner: 'tofu', holder: 'bori', passTo: 'momo' }),
      mk({ id: 2, status: 'RETURNING', owner: 'kong', holder: 'bori', passTo: 'kong' }),
      mk({ id: 3, status: 'READY_TO_PASS', owner: 'tofu', holder: 'bori', passTo: 'momo' }),
    ]
    const { outgoing } = homeSections(lib(books), 'bori')
    expect(outgoing).toHaveLength(2)
    const momo = outgoing.find((g) => g.to === 'momo')
    const kong = outgoing.find((g) => g.to === 'kong')
    expect(momo?.toOwner).toBe(false)
    expect(ids(momo?.books ?? [])).toEqual([1, 3])
    expect(kong?.toOwner).toBe(true)
  })

  it('outgoing-split-owner-and-reader: 같은 사람이 주인이자 다음 독자면 두 그룹', () => {
    const books = [
      mk({ id: 1, status: 'RETURNING', owner: 'kong', holder: 'bori', passTo: 'kong' }),
      mk({ id: 2, status: 'READY_TO_PASS', owner: 'tofu', holder: 'bori', passTo: 'kong' }),
    ]
    const { outgoing } = homeSections(lib(books), 'bori')
    expect(outgoing).toHaveLength(2)
    expect(outgoing.every((g) => g.to === 'kong')).toBe(true)
    expect(outgoing.filter((g) => g.toOwner)).toHaveLength(1)
    expect(outgoing.filter((g) => !g.toOwner)).toHaveLength(1)
  })

  it('outgoing-keeps-in-transit: 보낸 책도 받을 때까지 같은 묶음에 남는다 (시안)', () => {
    const sent = mk({ id: 1, status: 'IN_TRANSIT', owner: 'tofu', holder: 'bori', passTo: 'momo', queue: ['momo'] })
    const todo = mk({ id: 2, status: 'READY_TO_PASS', owner: 'tofu', holder: 'bori', passTo: 'momo', queue: ['momo'] })
    const { outgoing } = homeSections(lib([sent, todo]), 'bori')
    expect(outgoing).toHaveLength(1)
    expect(ids(outgoing[0]?.books ?? [])).toEqual([1, 2])
  })

  it('outgoing-return-in-transit: 보낸 반납(신청 행 없는 주인)도 toOwner', () => {
    const b = mk({ id: 1, status: 'IN_TRANSIT', owner: 'kong', holder: 'bori', passTo: 'kong' })
    expect(homeSections(lib([b]), 'bori').outgoing[0]?.toOwner).toBe(true)
  })

  it('todo-sent-group: 다 보낸 묶음은 할 일 개수에서 빠진다', () => {
    const b = mk({ id: 1, status: 'IN_TRANSIT', owner: 'tofu', holder: 'bori', passTo: 'momo', queue: ['momo'] })
    expect(todoCount(homeSections(lib([b]), 'bori'))).toBe(0)
  })

  it('reading-unread-only: 이미 읽은 책은 제외', () => {
    const unread = mk({ id: 1, status: 'READING', owner: 'momo', holder: 'bori' })
    const read = mk({ id: 2, status: 'READING', owner: 'momo', holder: 'bori', readers: { bori: 'CIRCULATION' } })
    expect(ids(homeSections(lib([unread, read]), 'bori').reading)).toEqual([1])
  })

  it('holding: 내가 보관 중인 책', () => {
    const b = mk({ id: 1, status: 'HOLDING', owner: 'momo', holder: 'bori' })
    expect(ids(homeSections(lib([b]), 'bori').holding)).toEqual([1])
  })

  it('owner-at-home-not-task: 집에 있는 내 책은 할 일이 아님', () => {
    const s = homeSections(lib([mk({ id: 1, status: 'AT_HOME', owner: 'bori' })]), 'bori')
    expect(isHomeEmpty(s)).toBe(true)
  })

  it('position-no-pass-to: 대기열 [tofu, bori] → 2', () => {
    const b = mk({ id: 1, status: 'READING', owner: 'momo', holder: 'momo', queue: ['tofu', 'bori'] })
    expect(queuePosition(b, 'bori')).toBe(2)
  })

  it('position-with-pass-to: 다음 받을 사람이 있으면 그 사람 뒤', () => {
    const b = mk({ id: 1, status: 'READY_TO_PASS', owner: 'momo', holder: 'momo', passTo: 'tofu', queue: ['tofu', 'bori'] })
    expect(queuePosition(b, 'bori')).toBe(2)
    const b2 = mk({ id: 2, status: 'READY_TO_PASS', owner: 'momo', holder: 'momo', passTo: 'tofu', queue: ['bori'] })
    expect(queuePosition(b2, 'bori')).toBe(2)
    expect(queuePosition(mk({ id: 3, owner: 'momo' }), 'bori')).toBeNull()
  })

  it('waiting-excludes-pass-to: 내가 받을 차례인 책은 신청 칸에 없음', () => {
    const b = mk({ id: 1, status: 'READY_TO_PASS', owner: 'momo', holder: 'momo', passTo: 'bori', queue: ['bori'] })
    const s = homeSections(lib([b]), 'bori')
    expect(s.waiting).toEqual([])
    expect(s.incoming).toHaveLength(1)
  })

  it('waiting: 순번과 함께 나옴', () => {
    const b = mk({ id: 1, status: 'READING', owner: 'momo', holder: 'momo', queue: ['tofu', 'bori'] })
    const s = homeSections(lib([b]), 'bori')
    expect(s.waiting).toEqual([{ book: b, position: 2 }])
  })

  it('unknown-member-name: 멤버 목록에 없는 보유자도 그룹을 만든다', () => {
    const b = mk({ id: 1, status: 'READY_TO_PASS', holder: 'ghost-id', passTo: 'bori' })
    expect(homeSections(lib([b]), 'bori').incoming[0]?.from).toBe('ghost-id')
  })

  it('empty: 책 0권', () => {
    const s = homeSections(lib([]), 'bori')
    expect(s).toEqual({ incoming: [], outgoing: [], reading: [], resting: [], holding: [], waiting: [] })
    expect(isHomeEmpty(s)).toBe(true)
  })
})

describe('home v1.1', () => {
  it('resting: 남이 다 읽고 보관 중인 내 책', () => {
    const mine = mk({ id: 1, status: 'HOLDING', owner: 'bori', holder: 'momo' })
    const selfKept = mk({ id: 2, status: 'HOLDING', owner: 'bori', holder: 'bori' })
    const others = mk({ id: 3, status: 'HOLDING', owner: 'momo', holder: 'tofu' })
    expect(ids(homeSections(lib([mine, selfKept, others]), 'bori').resting)).toEqual([1])
  })

  it('todo-count: 받을 사람별·보낼 사람별 묶음 수 + 읽는 책 수', () => {
    const s = homeSections(
      lib([
        mk({ id: 1, status: 'READY_TO_PASS', holder: 'momo', passTo: 'bori' }),
        mk({ id: 2, status: 'READY_TO_PASS', holder: 'momo', passTo: 'bori' }),
        mk({ id: 3, status: 'READY_TO_PASS', owner: 'tofu', holder: 'bori', passTo: 'kongi' }),
        mk({ id: 4, status: 'READING', owner: 'tofu', holder: 'bori' }),
        mk({ id: 5, status: 'HOLDING', owner: 'bori', holder: 'momo' }),
        mk({ id: 6, status: 'READING', owner: 'momo', holder: 'tofu', queue: ['bori'] }),
      ]),
      'bori',
    )
    expect(todoCount(s)).toBe(3)
  })

  it('empty: 보관 중인 책만 있으면 할 일 없음으로 본다', () => {
    const s = homeSections(lib([mk({ id: 1, status: 'HOLDING', owner: 'momo', holder: 'bori' })]), 'bori')
    expect(isHomeEmpty(s)).toBe(true)
  })

  it('not-empty: 쉬고 있는 내 책이 있으면 할 일 있음', () => {
    const s = homeSections(lib([mk({ id: 1, status: 'HOLDING', owner: 'bori', holder: 'momo' })]), 'bori')
    expect(isHomeEmpty(s)).toBe(false)
  })

  it('next-reader: 대기열 첫 사람(보유자 제외), 없으면 null', () => {
    expect(nextReader(mk({ id: 1, status: 'READING', holder: 'bori', queue: ['bori', 'momo', 'tofu'] }))).toBe('momo')
    expect(nextReader(mk({ id: 2, status: 'READING', holder: 'bori' }))).toBeNull()
  })
})

describe('incomingCount — 공유 사례 표 (DB incoming_count와 같음)', () => {
  it.each(cases.cases)('$id', (c) => {
    const books = c.books.map((b, i) =>
      mk({
        id: i + 1,
        status: b.status as BookStatus,
        owner: b.status === 'RETURNING' && b.passTo ? b.passTo : b.holder,
        holder: b.holder,
        passTo: b.passTo,
      }),
    )
    expect(incomingCount(lib(books), c.me)).toBe(c.expected)
  })
})
