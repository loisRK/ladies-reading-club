import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { LibraryBook } from '../domain/library'
import { SpineShelf } from './SpineShelf'

const makeBook = (id: number, title: string) =>
  ({
    id,
    title,
    author: null,
    publisher: null,
    coverUrl: null,
    pageCount: 200,
    createdAt: '2026-12-01T00:00:00Z',
    state: { book: { isbn: null } },
    reads: [],
  }) as unknown as LibraryBook

const wrap = (ui: React.ReactNode) => <MemoryRouter>{ui}</MemoryRouter>

describe('SpineShelf', () => {
  it('받은 순서대로 왼쪽부터 책등을 놓는다', () => {
    render(wrap(<SpineShelf books={[makeBook(3, '셋'), makeBook(1, '하나'), makeBook(2, '둘')]} />))
    const links = screen.getAllByRole('link')
    expect(links.map((l) => l.getAttribute('aria-label'))).toEqual(['셋', '하나', '둘'])
    expect(screen.getByTestId('shelf-board')).toBeInTheDocument()
  })

  it('책이 없으면 안내 문구와 선반만', () => {
    render(wrap(<SpineShelf books={[]} empty={<p>아직 없어요</p>} />))
    expect(screen.getByText('아직 없어요')).toBeInTheDocument()
    expect(screen.queryAllByRole('link')).toHaveLength(0)
    expect(screen.getByTestId('shelf-board')).toBeInTheDocument()
  })

  it('가로로 스크롤되고, 책 목록이 바뀌면 오른쪽 끝으로 간다', () => {
    const { rerender } = render(wrap(<SpineShelf books={[makeBook(1, '하나')]} />))
    const scroll = screen.getByTestId('spine-scroll')
    expect(scroll.className).toContain('overflow-x-auto')
    expect(scroll.className).toContain('no-scrollbar')
    Object.defineProperty(scroll, 'scrollWidth', { value: 500, configurable: true })
    rerender(wrap(<SpineShelf books={[makeBook(1, '하나'), makeBook(2, '둘')]} />))
    expect(scroll.scrollLeft).toBe(500)
  })

  it('처음 그릴 때도 오른쪽 끝으로 간다', () => {
    const orig = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollWidth')
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { value: 400, configurable: true })
    try {
      render(wrap(<SpineShelf books={[makeBook(1, '하나')]} />))
      expect(screen.getByTestId('spine-scroll').scrollLeft).toBe(400)
    } finally {
      if (orig) Object.defineProperty(HTMLElement.prototype, 'scrollWidth', orig)
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth
    }
  })
})
