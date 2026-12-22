import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ callFunction: vi.fn() }))
vi.mock('./functions', () => ({ callFunction: h.callFunction }))

const { searchBooks } = await import('./bookSearch')

beforeEach(() => h.callFunction.mockReset())

describe('searchBooks', () => {
  it('find 모드로 부르고 results 를 돌려준다', async () => {
    const results = [{ isbn13: '9788936434267', title: 'T', author: null, publisher: null, coverUrl: null, pubYear: null }]
    h.callFunction.mockResolvedValue({ ok: true, data: { results } })
    await expect(searchBooks('채식')).resolves.toEqual(results)
    expect(h.callFunction).toHaveBeenCalledWith('book-search', { mode: 'find', query: '채식' })
  })
  it('실패(502)면 code 로 던진다', async () => {
    h.callFunction.mockResolvedValue({ ok: false, status: 502, code: 'upstream' })
    await expect(searchBooks('채식')).rejects.toThrow('upstream')
  })
})
