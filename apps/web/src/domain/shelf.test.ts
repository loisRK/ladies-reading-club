import { describe, expect, it } from 'vitest'
import { ko } from '../i18n/ko'
import { en } from '../i18n/en'
import type { LibraryBook } from './library'
import { CARD_ACTIONS, cardNote, filterShelf, statusBadgeKey, statusLineKey } from './shelf'
import { availableActions } from './actions'
import type { BookStatus, ReadVia } from './types'

type Opts = {
  id: number
  title: string
  author?: string | null
  status?: BookStatus
  owner?: string
  holder?: string
  passTo?: string | null
  isbn?: string | null
  queue?: string[]
  readers?: Record<string, ReadVia>
}
const mk = (o: Opts): LibraryBook => ({
  id: o.id,
  title: o.title,
  author: o.author ?? null,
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
      isbn: o.isbn ?? null,
    },
    queue: o.queue ?? [],
    readers: o.readers ?? {},
    otherBooks: [],
  },
  reads: Object.entries(o.readers ?? {}).map(([member, via], i) => ({ member, via, finishedAt: `2026-12-0${i + 1}T00:00:00Z` })),
})

const orbit = mk({ id: 1, title: '궤도', author: '작가A' })
const whale = mk({ id: 2, title: '고래', owner: 'momo', holder: 'momo', status: 'READING', readers: {} })
const zero = mk({ id: 3, title: '0 영 ZERO 零', author: 'Someone', owner: 'dubu' })
const korea1 = mk({ id: 4, title: '한국이 싫어서', owner: 'bori', readers: { bori: 'CIRCULATION' } })
const korea2 = mk({ id: 5, title: '한국이 싫어서', owner: 'dubu' })
const queued = mk({ id: 6, title: '대기중', owner: 'momo', queue: ['bori'] })
const all = [orbit, whale, zero, korea1, korea2, queued]
const ids = (bs: LibraryBook[]) => bs.map((b) => b.id)

describe('filterShelf', () => {
  it('filter-each: 5종', () => {
    expect(ids(filterShelf(all, 'all', 'bori', ''))).toEqual([1, 2, 3, 4, 5, 6])
    expect(ids(filterShelf(all, 'reading', 'bori', ''))).toEqual([2])
    expect(ids(filterShelf(all, 'readByMe', 'bori', ''))).toEqual([4])
    expect(ids(filterShelf(all, 'mine', 'bori', ''))).toEqual([1, 4])
    expect(ids(filterShelf(all, 'requestable', 'bori', ''))).toEqual([1, 3, 5]) // 1: 주인이 집에 있는 안 읽은 책, 2: 누가 읽는 중이라 제외
  })

  it('requestable-excludes-read-and-queued: 읽은 책, 이미 대기 중인 책은 제외', () => {
    const r = ids(filterShelf(all, 'requestable', 'bori', ''))
    expect(r).not.toContain(4)
    expect(r).not.toContain(6)
  })

  it('requestable-only-resting: 누가 읽는 중·보낼 차례·배송 중인 책은 제외, 보관 중인 책은 포함', () => {
    const books = [
      mk({ id: 11, title: 'a', owner: 'momo', holder: 'dubu', status: 'READING' }),
      mk({ id: 12, title: 'b', owner: 'momo', holder: 'dubu', status: 'READY_TO_PASS', passTo: 'kong', queue: ['kong'], readers: { dubu: 'CIRCULATION' } }),
      mk({ id: 13, title: 'c', owner: 'momo', holder: 'dubu', status: 'IN_TRANSIT', passTo: 'kong', queue: ['kong'], readers: { dubu: 'CIRCULATION' } }),
      mk({ id: 14, title: 'd', owner: 'momo', holder: 'dubu', status: 'HOLDING', readers: { dubu: 'CIRCULATION' } }),
    ]
    expect(ids(filterShelf(books, 'requestable', 'bori', ''))).toEqual([14])
  })

  it('search-trim-case: 공백·대소문자 무시, 영문 섞인 제목, 같은 제목 두 권', () => {
    expect(ids(filterShelf(all, 'all', 'bori', '  zero '))).toEqual([3])
    expect(ids(filterShelf(all, 'all', 'bori', '한국'))).toEqual([4, 5])
    expect(ids(filterShelf(all, 'all', 'bori', 'SOMEONE'))).toEqual([3])
    expect(ids(filterShelf(all, 'all', 'bori', '   '))).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('검색은 필터와 함께 적용된다', () => {
    expect(ids(filterShelf(all, 'mine', 'bori', '한국'))).toEqual([4])
    expect(ids(filterShelf(all, 'all', 'bori', '없는책'))).toEqual([])
  })
})

describe('status keys', () => {
  it('status-keys-all-statuses: ARCHIVED 제외 6종 키가 ko/en에 있다', () => {
    const statuses: BookStatus[] = ['READING', 'READY_TO_PASS', 'IN_TRANSIT', 'RETURNING', 'HOLDING', 'AT_HOME']
    for (const s of statuses) {
      for (const k of [statusLineKey(s), statusBadgeKey(s)]) {
        expect(ko[k], k).toBeTruthy()
        expect(en[k], k).toBeTruthy()
      }
    }
  })
})

describe('cardNote (책장 카드 한 줄 안내, 버튼이 없을 때만)', () => {
  const note = (o: Opts, me: string) => cardNote(mk(o).state, me)
  it('버튼이 있으면 안내 없음 (받았어요·다 읽었어요·보냈어요·돌려받기·읽고 싶어요)', () => {
    expect(note({ id: 1, title: 'x', status: 'READY_TO_PASS', holder: 'momo', passTo: 'bori', queue: ['bori'] }, 'bori')).toBeNull()
    expect(note({ id: 1, title: 'x', status: 'READING', holder: 'bori', owner: 'momo' }, 'bori')).toBeNull()
    expect(note({ id: 1, title: 'x', status: 'READY_TO_PASS', holder: 'bori', owner: 'momo', passTo: 'tofu', queue: ['tofu'] }, 'bori')).toBeNull()
    expect(note({ id: 1, title: 'x', status: 'HOLDING', holder: 'momo', owner: 'bori' }, 'bori')).toBeNull()
    expect(note({ id: 1, title: 'x', status: 'HOLDING', holder: 'momo', owner: 'tofu', readers: { momo: 'CIRCULATION' } }, 'bori')).toBeNull()
  })
  it('보낸 책의 보유자 → 받는 사람이 받으면 끝', () => {
    expect(note({ id: 1, title: 'x', status: 'IN_TRANSIT', holder: 'bori', owner: 'momo', passTo: 'tofu', queue: ['tofu'] }, 'bori')).toEqual({ key: 'shelf.note.sent', to: 'tofu' })
  })
  it('내가 보관 중 / 내 책장에 있음', () => {
    expect(note({ id: 1, title: 'x', status: 'HOLDING', holder: 'bori', owner: 'momo', readers: { bori: 'CIRCULATION' } }, 'bori')).toEqual({ key: 'shelf.note.holding' })
    expect(note({ id: 1, title: 'x', status: 'AT_HOME', holder: 'bori', owner: 'bori', readers: { bori: 'CIRCULATION' } }, 'bori')).toEqual({ key: 'shelf.note.home' })
  })
  it('대기 중 → N번째 차례', () => {
    expect(note({ id: 1, title: 'x', status: 'READING', holder: 'momo', owner: 'tofu', queue: ['kong', 'bori'] }, 'bori')).toEqual({ key: 'shelf.note.queue', n: 2 })
  })
  it('읽은 책 (주인이 읽었어도) / 안 읽은 주인은 버튼', () => {
    expect(note({ id: 1, title: 'x', status: 'READING', holder: 'momo', owner: 'tofu', readers: { bori: 'SEPARATE' } }, 'bori')).toEqual({ key: 'shelf.note.read' })
    expect(note({ id: 1, title: 'x', status: 'READING', holder: 'momo', owner: 'bori', readers: { bori: 'CIRCULATION' } }, 'bori')).toEqual({ key: 'shelf.note.read' })
    // 안 읽은 주인은 자기 책도 신청할 수 있어 버튼이 보인다 (안내 없음)
    expect(note({ id: 1, title: 'x', status: 'READY_TO_PASS', holder: 'momo', owner: 'bori', passTo: 'tofu', queue: ['tofu'] }, 'bori')).toBeNull()
  })
  it('CARD_ACTIONS는 카드에 보이는 버튼만 (취소·더보기 없음)', () => {
    expect(CARD_ACTIONS).toEqual(['receive', 'finish', 'send', 'reclaim', 'request'])
    const v = availableActions(mk({ id: 1, title: 'x', status: 'READING', holder: 'momo', queue: ['bori'] }).state, 'bori')
    expect(v.primary.filter((a) => CARD_ACTIONS.includes(a))).toEqual([])
  })
})
