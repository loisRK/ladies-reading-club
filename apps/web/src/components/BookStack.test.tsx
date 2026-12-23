import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { LibraryBook } from '../domain/library'
import { spineHeight, spineThickness } from '../domain/spine'
import { BookStack, STACK_LENGTH_SCALE } from './BookStack'

const makeBook = (id: number, title: string, pageCount: number | null = 200, coverUrl: string | null = null) =>
  ({
    id, title, author: null, publisher: null, coverUrl, pageCount,
    createdAt: '2026-12-01T00:00:00Z', state: { book: { isbn: null } }, reads: [],
  }) as unknown as LibraryBook

const wrap = (ui: React.ReactNode) => <MemoryRouter>{ui}</MemoryRouter>

describe('BookStack', () => {
  it('받은 순서대로 위에서부터 눕혀 쌓고, 각 책은 상세로 가는 링크', () => {
    render(wrap(<BookStack books={[makeBook(3, '셋'), makeBook(1, '하나')]} />))
    const links = screen.getAllByRole('link')
    expect(links.map((l) => l.getAttribute('aria-label'))).toEqual(['셋', '하나'])
    expect(links[0]).toHaveAttribute('href', '/books/3')
    expect(screen.getByTestId('stack-base')).toBeInTheDocument()
  })

  it('누운 책: 가로 = 책 높이, 세로 = 쪽수로 정한 두께', () => {
    render(wrap(<BookStack books={[makeBook(1, '하나', 480)]} />))
    const link = screen.getByRole('link', { name: '하나' })
    expect(link.style.width).toBe(`${Math.round(spineHeight({ id: 1, isbn: null }) * STACK_LENGTH_SCALE)}px`)
    expect(link.style.height).toBe(`${spineThickness(480)}px`)
  })

  it('제목은 가로로 읽히게 (세로쓰기 아님), 한 줄', () => {
    render(wrap(<BookStack books={[makeBook(1, '아주 긴 제목이 들어간 책 한 권의 이야기와 그 뒤의 이야기')]} />))
    const title = screen.getByTestId('stack-title')
    expect(title.style.writingMode).toBe('')
    expect(title.style.whiteSpace).toBe('nowrap')
  })

  it('표지가 있으면 표지 왼쪽 끝을 돌려서 깐다', () => {
    render(wrap(<BookStack books={[makeBook(1, '하나', 200, 'https://example.com/c.jpg')]} />))
    expect(screen.getByTestId('spine-cover').style.transform).toContain('rotate(-90deg)')
  })

  it('책이 없으면 안내만', () => {
    render(wrap(<BookStack books={[]} empty={<p>비었어요</p>} />))
    expect(screen.getByText('비었어요')).toBeInTheDocument()
    expect(screen.queryAllByRole('link')).toHaveLength(0)
  })
})
