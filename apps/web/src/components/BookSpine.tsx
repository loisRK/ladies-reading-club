import { useState } from 'react'
import { Link } from 'react-router'
import type { LibraryBook } from '../domain/library'
import { spineColorIndex, spineHeight, spineThickness, spineTitle } from '../domain/spine'

// Tailwind 는 클래스 이름을 글자 그대로 찾으므로 전체 이름을 적어 둔다.
export const SPINE_BG = ['bg-spine-0', 'bg-spine-1', 'bg-spine-2', 'bg-spine-3', 'bg-spine-4'] as const

/** 책등 한 권. `scale` 은 두께·높이 배율 (내 책장 0.75). */
export function BookSpine({ book, scale = 1 }: { book: LibraryBook; scale?: number }) {
  // 실패 표시는 어느 주소가 실패했는지로 기억 → 주소가 바뀌면 자동으로 다시 시도
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const failed = failedUrl === book.coverUrl
  const w = Math.round(spineThickness(book.pageCount) * scale)
  const h = Math.round(spineHeight({ id: book.id, isbn: book.state.book.isbn }) * scale)
  const title = spineTitle(book.title, h - 28, w)
  const showCover = book.coverUrl !== null && !failed
  const colorClass = SPINE_BG[spineColorIndex(book.id)]

  return (
    <li className="shrink-0">
      <Link
        to={`/books/${book.id}`}
        aria-label={book.title}
        style={{ width: w, height: h }}
        className={`relative block overflow-hidden rounded-t-spine shadow-md ${colorClass}`}
      >
        {showCover && book.coverUrl && (
          <>
            <img src={book.coverUrl} alt="" hidden onError={() => setFailedUrl(book.coverUrl)} />
            <span
              data-testid="spine-cover"
              className="absolute inset-0"
              style={{
                backgroundImage: `url("${book.coverUrl.replace(/"/g, '%22')}")`,
                backgroundSize: 'auto 100%',
                backgroundPosition: 'left center',
                backgroundRepeat: 'no-repeat',
              }}
            />
          </>
        )}
        {/* 둥근 책등 느낌: 양 끝을 어둡게, 제목 바탕을 살짝 눌러 글씨가 보이게 */}
        <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-black/30 via-black/10 to-black/35" />
        <span
          aria-hidden="true"
          data-testid="spine-title"
          className="absolute inset-0 flex items-center justify-center font-semibold tracking-wide text-ink [text-shadow:0_1px_2px_var(--black)]"
          style={{
            writingMode: 'vertical-rl',
            whiteSpace: 'nowrap',
            fontSize: title.fontPx,
          }}
        >
          {title.text}
        </span>
      </Link>
    </li>
  )
}
