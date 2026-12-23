import { describe, expect, it } from 'vitest'
import type { LibraryBook, ReadInfo } from './library'
import { clubSpineOrder, myShelf, spineColorIndex, spineHeight, spineThickness, spineTitle, stackOffset, stackOrder } from './spine'

const mk = (id: number, createdAt: string, reads: ReadInfo[] = []): LibraryBook => ({
  id,
  title: `책${id}`,
  author: null,
  publisher: null,
  coverUrl: null,
  pageCount: null, kdcCode: null,
  createdAt,
  state: { book: { status: 'AT_HOME', owner: 'bori', holder: 'bori', passTo: null, isbn: null }, queue: [], readers: {}, otherBooks: [] },
  reads,
})
const rd = (member: string, finishedAt: string): ReadInfo => ({ member, via: 'CIRCULATION', finishedAt })

describe('spineThickness', () => {
  it('쪽수/12를 18~44로 자른다', () => {
    expect(spineThickness(120)).toBe(18)
    expect(spineThickness(320)).toBe(27)
    expect(spineThickness(900)).toBe(44)
  })
  it('쪽수를 모르면 26', () => {
    expect(spineThickness(null)).toBe(26)
    expect(spineThickness(0)).toBe(26)
  })
})

describe('spineHeight', () => {
  it('200~232 정수, 같은 책은 늘 같은 높이', () => {
    const a = spineHeight({ id: 1, isbn: '9788937460449' })
    expect(a).toBe(spineHeight({ id: 99, isbn: '9788937460449' }))
    for (let id = 1; id <= 50; id++) {
      const h = spineHeight({ id, isbn: null })
      expect(Number.isInteger(h)).toBe(true)
      expect(h).toBeGreaterThanOrEqual(200)
      expect(h).toBeLessThanOrEqual(232)
    }
  })
  it('책마다 다르게 나온다 (50권 중 높이가 5가지 이상)', () => {
    const hs = new Set(Array.from({ length: 50 }, (_, i) => spineHeight({ id: i + 1, isbn: null })))
    expect(hs.size).toBeGreaterThanOrEqual(5)
  })
})

describe('spineColorIndex', () => {
  it('0~4, 같은 id는 같은 색', () => {
    expect(spineColorIndex(7)).toBe(spineColorIndex(7))
    for (let id = 1; id <= 20; id++) {
      expect(spineColorIndex(id)).toBeGreaterThanOrEqual(0)
      expect(spineColorIndex(id)).toBeLessThan(5)
    }
  })
})

describe('spineTitle', () => {
  it('짧은 제목은 14px 그대로', () => {
    expect(spineTitle('궤도', 200, 30)).toEqual({ text: '궤도', fontPx: 14 })
  })
  it('두께가 얇으면 두께-6 이 상한', () => {
    expect(spineTitle('궤도', 200, 18).fontPx).toBe(12)
  })
  it('길면 들어갈 만큼 줄인다 (한 줄)', () => {
    const r = spineTitle('나미야 잡화점의 기적', 120, 30)
    expect(r.text).toBe('나미야 잡화점의 기적')
    expect(r.fontPx).toBe(12)
    expect(r.fontPx).toBeGreaterThanOrEqual(9)
    expect(r.fontPx).toBeLessThan(14)
  })
  it('9px로도 안 들어가면 9px + 끝을 …', () => {
    const r = spineTitle('아주 아주 아주 아주 아주 아주 아주 긴 제목입니다 정말로', 180, 18)
    expect(r.fontPx).toBe(9)
    expect(r.text.endsWith('…')).toBe(true)
    expect(r.text.length).toBeLessThan(30)
    // 잘린 글자 + … 이 실제로 길이 안에 들어간다 (… 은 1단위)
    const units = Array.from(r.text.slice(0, -1)).reduce((s, ch) => s + (ch === ' ' ? 0.35 : 1), 0) + 1
    expect(units * 9).toBeLessThanOrEqual(180)
  })
  it('「」 같은 CJK 부호·전각 문자는 1단위로 센다', () => {
    // 4글자(한글 2 + 「」) = 4단위 → 길이 36px 에 9px 로 딱 들어가 자르지 않음
    expect(spineTitle('「가나」', 36, 30)).toEqual({ text: '「가나」', fontPx: 9 })
    // 0.6 이면 들어갔겠지만 1단위면 길이 35px 에서는 잘린다
    expect(spineTitle('「가나」', 35, 30).text.endsWith('…')).toBe(true)
    expect(spineTitle('Ａ', 8, 30).text).toBe('…')
  })
  it('영어는 한글보다 좁게 친다', () => {
    const en = spineTitle('The Remains of the Day', 200, 30).fontPx
    const ko = spineTitle('가나다라마바사아자차카타파하가나다라마바사아', 200, 30).fontPx
    expect(en).toBeGreaterThan(ko)
  })
})

describe('clubSpineOrder', () => {
  it('오래된 책이 왼쪽, 원본 배열은 그대로', () => {
    const input = [mk(3, '2026-12-03T00:00:00Z'), mk(2, '2026-12-02T00:00:00Z'), mk(1, '2026-12-01T00:00:00Z')]
    const out = clubSpineOrder(input)
    expect(out.map((b) => b.id)).toEqual([1, 2, 3])
    expect(input.map((b) => b.id)).toEqual([3, 2, 1])
    expect(out).not.toBe(input)
  })
})

describe('myShelf', () => {
  const now = new Date('2026-12-22T03:00:00Z')
  it('내 읽은 기록이 있는 책만, 내 finishedAt 오름차순', () => {
    const a = mk(1, '2026-12-01T00:00:00Z', [rd('bori', '2026-12-10T00:00:00Z')])
    const b = mk(2, '2026-12-02T00:00:00Z', [rd('bori', '2026-12-05T00:00:00Z')])
    const c = mk(3, '2026-12-03T00:00:00Z', [rd('momo', '2026-12-04T00:00:00Z')])
    const r = myShelf([a, b, c], 'bori', now)
    expect(r.books.map((x) => x.id)).toEqual([2, 1])
    expect(r.total).toBe(2)
  })
  it('올해/모두 권수는 서울 기준', () => {
    const a = mk(1, '2026-01-01T00:00:00Z', [rd('bori', '2026-12-31T14:00:00Z')])
    const b = mk(2, '2026-01-01T00:00:00Z', [rd('bori', '2025-12-31T15:30:00Z')])
    const c = mk(3, '2026-01-01T00:00:00Z', [rd('bori', '2025-12-31T14:00:00Z')])
    const r = myShelf([a, b, c], 'bori', now)
    expect(r.thisYear).toBe(2)
    expect(r.total).toBe(3)
  })
  it('읽은 책이 없으면 0/0, 빈 배열', () => {
    const c = mk(3, '2026-12-03T00:00:00Z', [rd('momo', '2026-12-04T00:00:00Z')])
    expect(myShelf([c], 'bori', now)).toEqual({ books: [], thisYear: 0, total: 0 })
    expect(myShelf([], 'bori', now)).toEqual({ books: [], thisYear: 0, total: 0 })
  })
})

describe('쌓아서 보기', () => {
  it('stackOrder: 최근 책이 맨 위(배열 앞), 원본은 그대로', () => {
    const a = { id: 1, createdAt: '2026-12-01T00:00:00Z' } as LibraryBook
    const b = { id: 2, createdAt: '2026-12-03T00:00:00Z' } as LibraryBook
    const c = { id: 3, createdAt: '2026-12-02T00:00:00Z' } as LibraryBook
    const src = [a, b, c]
    expect(stackOrder(src).map((x) => x.id)).toEqual([2, 3, 1])
    expect(src.map((x) => x.id)).toEqual([1, 2, 3])
  })
  it('stackOffset: 같은 책이면 늘 같은 값, -12~12px', () => {
    for (let id = 1; id < 200; id++) {
      const o = stackOffset(id)
      expect(o).toBe(stackOffset(id))
      expect(o).toBeGreaterThanOrEqual(-12)
      expect(o).toBeLessThanOrEqual(12)
    }
    expect(new Set(Array.from({ length: 20 }, (_, i) => stackOffset(i + 1))).size).toBeGreaterThan(3)
  })
})
