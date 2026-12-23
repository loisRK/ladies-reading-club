import { describe, expect, it } from 'vitest'
import { fromFound, fromManual, inClub, type FoundBook } from './register'
import type { LibraryBook } from './library'

const inBook = (isbn: string | null): LibraryBook => ({
  id: 1,
  title: 't',
  author: null,
  publisher: null,
  coverUrl: null,
  pageCount: null, kdcCode: null,
  createdAt: '2026-12-01T00:00:00Z',
  state: { book: { status: 'AT_HOME', owner: 'bori', holder: 'bori', passTo: null, isbn }, queue: [], readers: {}, otherBooks: [] },
  reads: [],
})

describe('inClub', () => {
  it('같은 isbn 이 있으면 true', () => {
    expect(inClub([inBook('9788936434267')], '9788936434267')).toBe(true)
  })
  it('없으면 false', () => {
    expect(inClub([inBook('9788936434267')], '9780000000002')).toBe(false)
  })
  it('isbn 이 null 이면 false', () => {
    expect(inClub([inBook(null)], null)).toBe(false)
  })
})

describe('fromFound', () => {
  it('필드를 옮긴다', () => {
    const f: FoundBook = { isbn13: '9788936434267', title: '채식주의자', author: '한강', publisher: '창비', coverUrl: 'https://x/c.jpg', pubYear: '2007' }
    expect(fromFound(f)).toEqual({ isbn: '9788936434267', title: '채식주의자', author: '한강', publisher: '창비', coverUrl: 'https://x/c.jpg' })
  })
  it('빈 값은 null 그대로', () => {
    const f: FoundBook = { isbn13: null, title: 'T', author: null, publisher: null, coverUrl: null, pubYear: null }
    expect(fromFound(f)).toEqual({ isbn: null, title: 'T', author: null, publisher: null, coverUrl: null })
  })
})

describe('fromManual', () => {
  it('isbn·표지는 null, 빈 저자는 그대로 넘긴다', () => {
    expect(fromManual({ title: 'T', author: '', publisher: '' })).toEqual({ isbn: null, title: 'T', author: '', publisher: '', coverUrl: null })
  })
})
