import { useState } from 'react'
import { Link } from 'react-router'
import { BookCover } from '../components/BookCover'
import { OfflineBanner } from '../components/OfflineBanner'
import { Button, inputClass, Note } from '../components/ui'
import { filterShelf, SHELF_FILTERS, statusBadgeKey, type ShelfFilter } from '../domain/shelf'
import { t } from '../i18n'
import { useLibrary, useMe } from '../lib/queries'
import { PageTitle } from '../components/PageTitle'
import { SpineShelf } from '../components/SpineShelf'
import { ViewToggle } from '../components/ViewToggle'
import { clubSpineOrder } from '../domain/spine'
import { readShelfView, saveShelfView, type ShelfView } from '../lib/shelfView'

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
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('shelf.search')}
          aria-label={t('shelf.search')}
          className={inputClass}
        />
        <div role="radiogroup" aria-label={t('shelf.filters')} className="-mx-4 flex gap-2 overflow-x-auto px-4">
          {SHELF_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={filter === f}
              onClick={() => setFilter(f)}
              className={`min-h-11 shrink-0 rounded-pill px-4 text-sm font-bold ${
                filter === f ? 'bg-primary text-on-primary' : 'bg-indigo text-ink-2'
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
          <Note>{t('shelf.emptyFiltered')}</Note>
        ) : view === 'spine' ? (
          <>
            <p className="text-sm text-ink-2">{t('shelf.count', { n: shown.length })}</p>
            <SpineShelf books={clubSpineOrder(shown)} />
          </>
        ) : (
          <ul className="grid grid-cols-2 gap-3">
            {shown.map((b) => (
              <li key={b.id}>
                <Link to={`/books/${b.id}`} className="flex min-h-11 flex-col gap-2 rounded-lg bg-indigo p-2">
                  <BookCover title={b.title} coverUrl={b.coverUrl} size="card" />
                  <span className="line-clamp-2 text-sm font-bold">{b.title}</span>
                  <span className="self-start rounded-pill bg-indigo-2 px-2 py-0.5 text-xs text-ink-2">
                    {t(statusBadgeKey(b.state.book.status))}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  )
}
