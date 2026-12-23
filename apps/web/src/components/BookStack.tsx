import { useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { LibraryBook } from '../domain/library'
import { spineColorIndex, spineHeight, spineThickness, spineTitle, stackOffset } from '../domain/spine'
import { SPINE_BG } from './BookSpine'

/** 누운 책의 가로 길이 = 책등 높이 × 이 배율 (화면 폭 375px에서 넘치지 않게). */
export const STACK_LENGTH_SCALE = 1.2

/** 눕힌 책 한 권. 표지 왼쪽 끝을 -90° 돌려 깔고, 제목은 가로로 읽히게. */
function LyingBook({ book }: { book: LibraryBook }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const len = Math.round(spineHeight({ id: book.id, isbn: book.state.book.isbn }) * STACK_LENGTH_SCALE)
  const thick = spineThickness(book.pageCount)
  const title = spineTitle(book.title, len - 28, thick)
  const showCover = book.coverUrl !== null && failedUrl !== book.coverUrl

  return (
    <li className="shrink-0" style={{ transform: `translateX(${stackOffset(book.id)}px)` }}>
      <Link
        to={`/books/${book.id}`}
        aria-label={book.title}
        style={{ width: len, height: thick }}
        className={`relative block overflow-hidden rounded-[3px] shadow-sm ${SPINE_BG[spineColorIndex(book.id)]}`}
      >
        {showCover && book.coverUrl && (
          <>
            <img src={book.coverUrl} alt="" hidden onError={() => setFailedUrl(book.coverUrl)} />
            {/* 세운 책등(폭 thick × 높이 len)을 가운데에 두고 -90° 돌려 누운 책을 덮는다 */}
            <span
              data-testid="spine-cover"
              className="absolute top-1/2 left-1/2"
              style={{
                width: thick,
                height: len,
                transform: 'translate(-50%, -50%) rotate(-90deg)',
                backgroundImage: `url("${book.coverUrl.replace(/"/g, '%22')}")`,
                backgroundSize: 'auto 100%',
                backgroundPosition: 'left center',
                backgroundRepeat: 'no-repeat',
              }}
            />
          </>
        )}
        <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-b from-black/20 via-black/10 to-black/30" />
        <span
          aria-hidden="true"
          data-testid="stack-title"
          className="absolute inset-0 flex items-center justify-center px-3.5 font-semibold tracking-wide text-ink [text-shadow:0_1px_2px_var(--black)]"
          style={{ whiteSpace: 'nowrap', fontSize: title.fontPx }}
        >
          {title.text}
        </span>
      </Link>
    </li>
  )
}

/** 쌓아서 보기: 받은 순서대로 위에서부터 눕혀 쌓고, 맨 아래에 받침. 세로로는 화면과 함께 스크롤. */
export function BookStack({ books, empty }: { books: LibraryBook[]; empty?: ReactNode }) {
  if (books.length === 0) return <>{empty}</>
  return (
    <div className="flex flex-col items-center pt-2">
      <ul className="flex flex-col items-center gap-px">
        {books.map((b) => (
          <LyingBook key={b.id} book={b} />
        ))}
      </ul>
      <div data-testid="stack-base" className="h-2.5 w-full max-w-[320px] rounded-[2px] bg-gradient-to-b from-shelf-wood to-shelf-wood-dark" />
    </div>
  )
}
