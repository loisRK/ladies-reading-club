import { useState } from 'react'
import { Link } from 'react-router'
import { BookCover } from '../components/BookCover'
import { OfflineBanner } from '../components/OfflineBanner'
import { Button, Note } from '../components/ui'
import { BookActions } from '../components/BookActions'
import type { LibraryBook } from '../domain/library'
import { CARD_ACTIONS, cardNote, filterShelf, SHELF_FILTERS, statusBadgeKey, type ShelfFilter } from '../domain/shelf'
import type { BookStatus, MemberId } from '../domain/types'
import { withSubject } from '../i18n/particle'
import { t } from '../i18n'
import { useLibrary, useMe } from '../lib/queries'
import { PageTitle } from '../components/PageTitle'
import { SpineShelf } from '../components/SpineShelf'
import { ViewToggle } from '../components/ViewToggle'
import { clubSpineOrder } from '../domain/spine'
import { readShelfView, saveShelfView, type ShelfView } from '../lib/shelfView'

// 상태 점 색 (시안 .badge i)
const DOT: Record<BookStatus, string> = {
  READING: 'bg-primary',
  READY_TO_PASS: 'bg-magenta',
  IN_TRANSIT: 'bg-magenta',
  RETURNING: 'bg-magenta',
  HOLDING: 'bg-link',
  AT_HOME: 'bg-link',
  ARCHIVED: 'bg-ink-3',
}

function ShelfCard({ book, me, name }: { book: LibraryBook; me: MemberId; name: (m: MemberId) => string }) {
  const { status, owner } = book.state.book
  const note = cardNote(book.state, me)
  return (
    <li className="flex flex-col gap-2 rounded-[20px] bg-indigo p-3">
      <Link to={`/books/${book.id}`} className="flex min-h-11 flex-col gap-2">
        <span className="mx-auto w-[104px] pt-1">
          <BookCover title={book.title} coverUrl={book.coverUrl} size="card" />
        </span>
        <span className="line-clamp-2 text-[15px] leading-tight font-extrabold">{book.title}</span>
        <span className="-mt-1 truncate text-xs text-ink-2">
          {owner === me ? t('book.ownerMine') : t('book.owner', { name: name(owner) })}
        </span>
        <span className="inline-flex items-center gap-1.5 self-start rounded-lg bg-indigo-2 px-2.5 py-1 text-[13px] font-semibold">
          <i aria-hidden="true" className={`size-[7px] rounded-full ${DOT[status]}`} />
          {t(statusBadgeKey(status))}
        </span>
      </Link>
      <div className="mt-auto">
        {note ? (
          <p className="flex min-h-10 items-center justify-center rounded-sm bg-indigo-2 px-2 py-2 text-center text-sm font-semibold text-ink-2">
            {note.key === 'shelf.note.sent'
              ? t(note.key, { to: name(note.to), toSubj: withSubject(name(note.to)) })
              : note.key === 'shelf.note.queue'
                ? t(note.key, { n: note.n })
                : t(note.key)}
          </p>
        ) : (
          <BookActions book={book} me={me} only={CARD_ACTIONS} />
        )}
      </div>
    </li>
  )
}

export function Shelf() {
  const lib = useLibrary()
  const me = useMe()
  const [filter, setFilter] = useState<ShelfFilter>('all')
  const [query, setQuery] = useState('')
  const [view, setView] = useState<ShelfView>(() => readShelfView())
  const changeView = (v: ShelfView) => {
    setView(v)
    saveShelfView(v)
  }

  const failed = (lib.isError && !lib.data) || (me.isError && !me.data)
  const books = lib.data?.books
  const meId = me.data?.id
  const ready = books !== undefined && meId !== undefined
  const shown = ready ? filterShelf(books, filter, meId, query) : []

  return (
    <>
      <OfflineBanner />
      <main className="flex flex-col gap-4 p-4">
        <PageTitle
          title={t('shelf.title')}
          action={
            <div className="flex items-center gap-2">
              <ViewToggle value={view} onChange={changeView} />
              <Link to="/register" className="flex min-h-11 items-center rounded-pill bg-primary px-4 text-sm font-bold text-on-primary">
                {t('shelf.add')}
              </Link>
            </div>
          }
        />
        {ready && <p className="-mt-2 text-sm text-ink-2">{t('shelf.total', { n: books.length })}</p>}
        <label className="flex h-[50px] items-center gap-2.5 rounded-lg bg-indigo px-4">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className="shrink-0 text-ink-3">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-4-4" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('shelf.search')}
            aria-label={t('shelf.search')}
            className="min-w-0 grow bg-transparent text-base outline-none placeholder:text-ink-3"
          />
        </label>
        <div role="radiogroup" aria-label={t('shelf.filters')} className="-mx-4 flex gap-2 overflow-x-auto px-4">
          {SHELF_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={filter === f}
              onClick={() => setFilter(f)}
              className={`min-h-11 shrink-0 rounded-pill px-4 text-sm font-bold ${
                filter === f ? 'bg-ink text-ink-dark' : 'bg-indigo text-ink-2'
              }`}
            >
              {t(`shelf.filter.${f}`)}
            </button>
          ))}
        </div>

        {failed ? (
          <div className="flex flex-col items-start gap-3">
            <Note>{t('shelf.loadFailed')}</Note>
            <Button
              onClick={() => {
                void lib.refetch()
                void me.refetch()
              }}
            >
              {t('common.retry')}
            </Button>
          </div>
        ) : !ready ? (
          <Note>{t('common.loading')}</Note>
        ) : books.length === 0 ? (
          <div className="flex flex-col items-start gap-3">
            <Note>{t('shelf.empty')}</Note>
            <Link to="/register" className="flex min-h-11 items-center rounded-pill bg-primary px-4 text-on-primary">
              {t('shelf.addFirst')}
            </Link>
          </div>
        ) : shown.length === 0 ? (
          <p className="py-10 text-center text-sm text-ink-2">{t('shelf.emptyFiltered')}</p>
        ) : view === 'spine' ? (
          <SpineShelf books={clubSpineOrder(shown)} />
        ) : (
          <ul className="grid grid-cols-2 gap-3">
            {shown.map((b) => (
              <ShelfCard key={b.id} book={b} me={meId} name={(m) => lib.data?.name(m) ?? t('member.unknown')} />
            ))}
          </ul>
        )}
      </main>
    </>
  )
}
