import { describe, expect, it } from 'vitest'
import { ko } from '../i18n/ko'
import { en } from '../i18n/en'
import type { LibraryBook } from './library'
import { filterShelf, statusBadgeKey, statusLineKey } from './shelf'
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
  pageCount: null,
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
    expect(ids(filterShelf(all, 'requestable', 'bori', ''))).toEqual([1, 2, 3, 5]) // 1: 주인이 집에 있는 안 읽은 책
  })

  it('requestable-excludes-read-and-queued: 읽은 책, 이미 대기 중인 책은 제외', () => {
    const r = ids(filterShelf(all, 'requestable', 'bori', ''))
    expect(r).not.toContain(4)
    expect(r).not.toContain(6)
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
