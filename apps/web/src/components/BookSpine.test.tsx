import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { spineColorIndex, spineHeight, spineThickness, spineTitle } from '../domain/spine'
import type { LibraryBook } from '../domain/library'
import { BookSpine } from './BookSpine'

function makeBook(over: Partial<LibraryBook> = {}): LibraryBook {
  return {
    id: 7,
    title: '긴 제목의 책',
    author: null,
    publisher: null,
    coverUrl: 'https://x/y.jpg',
    pageCount: 320,
    createdAt: '2026-12-01T00:00:00Z',
    state: { book: { isbn: '9788937462788' } },
    reads: [],
    ...over,
  } as unknown as LibraryBook
}

const renderSpine = (book: LibraryBook, scale?: number) =>
  render(
    <MemoryRouter>
      <BookSpine book={book} scale={scale} />
    </MemoryRouter>,
  )

describe('BookSpine', () => {
  it('링크 이름은 제목, 주소는 /books/7', () => {
    renderSpine(makeBook())
    const link = screen.getByRole('link', { name: '긴 제목의 책' })
    expect(link).toHaveAttribute('href', '/books/7')
  })

  it('너비는 두께, 높이는 책마다 고정된 값', () => {
    renderSpine(makeBook())
    const link = screen.getByRole('link')
    expect(link.style.width).toBe(`${spineThickness(320)}px`)
    expect(link.style.height).toBe(`${spineHeight({ id: 7, isbn: '9788937462788' })}px`)
  })

  it('scale 0.75면 둘 다 0.75배 반올림', () => {
    renderSpine(makeBook(), 0.75)
    const link = screen.getByRole('link')
    expect(link.style.width).toBe(`${Math.round(spineThickness(320) * 0.75)}px`)
    expect(link.style.height).toBe(`${Math.round(spineHeight({ id: 7, isbn: '9788937462788' }) * 0.75)}px`)
  })

  it('제목은 한 줄 세로 글씨, 글씨 크기는 spineTitle 값', () => {
    const { container } = renderSpine(makeBook())
    const h = spineHeight({ id: 7, isbn: '9788937462788' })
    const expected = spineTitle('긴 제목의 책', h - 16, spineThickness(320))
    const title = container.querySelector('[data-testid="spine-title"]') as HTMLElement
    expect(title.style.whiteSpace).toBe('nowrap')
    expect(title.style.writingMode).toBe('vertical-rl')
    expect(title.style.fontSize).toBe(`${expected.fontPx}px`)
    expect(title).toHaveTextContent(expected.text)
    expect(title).toHaveAttribute('aria-hidden', 'true')
  })

  it('표지 그림은 왼쪽 끝 기준 배경', () => {
    renderSpine(makeBook())
    const cover = screen.getByTestId('spine-cover')
    expect(cover.style.backgroundImage).toContain('https://x/y.jpg')
    expect(cover.style.backgroundPosition).toBe('left center')
    expect(cover.style.backgroundSize).toBe('auto 100%')
  })

  it('그림이 안 열리면 단색 책등으로 바뀐다', () => {
    const { container } = renderSpine(makeBook())
    fireEvent.error(container.querySelector('img') as HTMLImageElement)
    expect(screen.queryByTestId('spine-cover')).toBeNull()
    expect(screen.getByRole('link').className).toContain(`bg-spine-${spineColorIndex(7)}`)
  })

  it('표지 주소가 없으면 처음부터 단색', () => {
    const { container } = renderSpine(makeBook({ coverUrl: null }))
    expect(container.querySelector('img')).toBeNull()
    expect(screen.queryByTestId('spine-cover')).toBeNull()
    expect(screen.getByRole('link').className).toContain(`bg-spine-${spineColorIndex(7)}`)
  })

  it('단색 바탕이 늘 깔려 있다 (그림이 있어도)', () => {
    renderSpine(makeBook())
    expect(screen.getByRole('link').className).toContain(`bg-spine-${spineColorIndex(7)}`)
  })

  it('위쪽 모서리는 2px 토큰(rounded-t-spine), 12px 짜리 rounded-t-sm 아님', () => {
    renderSpine(makeBook())
    const cls = screen.getByRole('link').className
    expect(cls).toContain('rounded-t-spine')
    expect(cls).not.toContain('rounded-t-sm')
  })

  it('표지 주소의 큰따옴표는 %22 로 바꿔 url() 이 깨지지 않는다', () => {
    renderSpine(makeBook({ coverUrl: 'https://x/a"b.jpg' }))
    const bg = screen.getByTestId('spine-cover').style.backgroundImage
    expect(bg).toContain('%22')
    expect(bg).not.toContain('a"b')
  })

  it('제목에 그림자와 토큰 글자색', () => {
    renderSpine(makeBook())
    const cls = screen.getByTestId('spine-title').className
    expect(cls).toContain('text-ink')
    expect(cls).toContain('text-shadow')
  })

  it('실패 뒤 표지 주소가 바뀌면 그림이 다시 나온다', () => {
    const { container, rerender } = renderSpine(makeBook())
    fireEvent.error(container.querySelector('img') as HTMLImageElement)
    expect(screen.queryByTestId('spine-cover')).toBeNull()
    rerender(
      <MemoryRouter>
        <BookSpine book={makeBook({ coverUrl: 'https://x/new.jpg' })} />
      </MemoryRouter>,
    )
    expect(screen.getByTestId('spine-cover').style.backgroundImage).toContain('https://x/new.jpg')
  })
})
