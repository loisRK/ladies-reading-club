import { inClub, type FoundBook } from '../domain/register'
import type { LibraryBook } from '../domain/library'
import { t } from '../i18n'
import { BookCover } from './BookCover'

/** 검색 결과 한 줄 (책 등록·책 정보 찾기 공용). 모임에 같은 ISBN 책이 있으면 분홍 안내. */
export function FoundRow({ f, books, onPick, disabled }: { f: FoundBook; books: LibraryBook[]; onPick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={disabled}
      className="flex min-h-11 w-full items-center gap-3 rounded-lg bg-indigo px-3.5 py-3 text-left disabled:opacity-40"
    >
      <span className="w-11 shrink-0">
        <BookCover title={f.title} coverUrl={f.coverUrl} size="card" />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="line-clamp-2 font-extrabold">{f.title}</span>
        {(f.author || f.publisher || f.pubYear) && (
          <span className="text-xs text-ink-2">{[f.author, f.publisher, f.pubYear].filter(Boolean).join(' · ')}</span>
        )}
        {inClub(books, f.isbn13) && <span className="mt-0.5 text-xs font-semibold text-magenta">{t('register.inClub')}</span>}
      </span>
    </button>
  )
}
