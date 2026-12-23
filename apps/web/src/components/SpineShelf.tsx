import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import type { LibraryBook } from '../domain/library'
import { BookSpine } from './BookSpine'

/** 책등을 왼→오로 세우고 아래에 나무 선반 띠. 가로 스크롤은 이 안에서만, 열면 오른쪽 끝(최근 책)부터. */
export function SpineShelf({ books, scale = 1, empty }: { books: LibraryBook[]; scale?: number; empty?: ReactNode }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const idKey = books.map((b) => b.id).join(',')

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [idKey])

  return (
    <div>
      {books.length === 0 && empty}
      <div ref={scrollRef} data-testid="spine-scroll" className="no-scrollbar overflow-x-auto pt-2">
        <div className="w-max min-w-full">
          <ul className="flex items-end gap-[3px] px-4">
            {books.map((b) => (
              <BookSpine key={b.id} book={b} scale={scale} />
            ))}
          </ul>
          <div data-testid="shelf-board" className="h-2.5 bg-gradient-to-b from-shelf-wood to-shelf-wood-dark" />
        </div>
      </div>
    </div>
  )
}
