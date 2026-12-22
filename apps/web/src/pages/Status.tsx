import { useState } from 'react'
import { Link } from 'react-router'
import { Avatar } from '../components/Avatar'
import { BookCover } from '../components/BookCover'
import { OfflineBanner } from '../components/OfflineBanner'
import { PageTitle } from '../components/PageTitle'
import { Button, Note } from '../components/ui'
import type { LibraryBook } from '../domain/library'
import { statusBadgeKey, statusLineKey } from '../domain/shelf'
import { cellOf, page, passedThrough, personSummary, readCount, statusStats, type Cell } from '../domain/status'
import type { MemberId } from '../domain/types'
import { t, type MessageKey } from '../i18n'
import { withSubject } from '../i18n/particle'
import { useLibrary, useMe } from '../lib/queries'

type View = 'grid' | 'people' | 'books'
const VIEWS: View[] = ['grid', 'people', 'books']

const EMOJI: Record<Cell['kind'], string> = {
  read: '✅', separate: '🔁', reading: '📖', toSend: '📦', transit: '🚚', incoming: '📥',
  queue: '⏳', holding: '☕', returning: '↩️', home: '🗄️', none: '·',
}
const LEGEND: Exclude<Cell['kind'], 'none'>[] = ['read', 'separate', 'reading', 'toSend', 'transit', 'incoming', 'queue', 'holding', 'returning', 'home']

type Member = { id: MemberId; name: string }

function CellMark({ cell }: { cell: Cell }) {
  const label = t(`status.cell.${cell.kind}` as MessageKey)
  return (
    <>
      <span aria-hidden="true" className={`inline-flex items-baseline whitespace-nowrap ${cell.kind === 'none' ? 'text-ink-3' : ''}`}>
        {EMOJI[cell.kind]}
        {cell.kind === 'queue' && <span className="ml-0.5 text-xs font-bold">{cell.n}</span>}
      </span>
      <span className="sr-only">{cell.kind === 'queue' ? `${label} ${cell.n}` : label}</span>
    </>
  )
}

function Grid({ books, members, me }: { books: LibraryBook[]; members: Member[]; me: MemberId }) {
  const [p, setP] = useState(0)
  const pg = page(books, p)
  const col = (m: MemberId) => (m === me ? 'bg-primary/20' : '')
  return (
    <div className="flex flex-col gap-3">
      <div className="-mx-4 overflow-x-auto px-4">
        <table className="w-full border-separate border-spacing-0 text-center text-sm">
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 bg-canvas px-2 py-2 text-left text-xs text-ink-2">{t('status.col.book')}</th>
              {members.map((m) => (
                <th key={m.id} scope="col" className={`min-w-11 px-1 py-2 text-xs font-bold whitespace-nowrap ${col(m.id)}`}>{m.name}</th>
              ))}
              <th scope="col" className="px-2 py-2 text-xs text-ink-2">{t('status.col.read')}</th>
            </tr>
          </thead>
          <tbody>
            {pg.items.map((b) => (
              <tr key={b.id}>
                <th scope="row" className="sticky left-0 z-10 max-w-32 border-t border-line bg-canvas px-2 py-2 text-left font-normal">
                  <Link to={`/books/${b.id}`} className="flex min-h-11 flex-col justify-center">
                    <b className="truncate text-sm">{b.title}</b>
                    <span className="truncate text-xs text-ink-2">🏠 {members.find((m) => m.id === b.state.book.owner)?.name ?? t('member.unknown')}</span>
                  </Link>
                </th>
                {members.map((m) => (
                  <td key={m.id} className={`min-w-11 border-t border-line px-1 py-2 text-base whitespace-nowrap ${col(m.id)}`}>
                    <CellMark cell={cellOf(b.state, m.id)} />
                  </td>
                ))}
                <td className="border-t border-line px-2 py-2 text-xs whitespace-nowrap text-ink-2">
                  {members.filter((m) => Object.hasOwn(b.state.readers, m.id)).length}/{members.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className="sticky left-0 z-10 border-t border-line bg-canvas px-2 py-2 text-left text-xs font-normal text-ink-2">{t('status.foot.read')}</th>
              {members.map((m) => (
                <td key={m.id} className={`border-t border-line px-1 py-2 font-bold ${col(m.id)}`}>{readCount(books, m.id)}</td>
              ))}
              <td className="border-t border-line" />
            </tr>
          </tfoot>
        </table>
      </div>

      {pg.pages > 1 && (
        <nav aria-label={t('status.pageLabel', { n: pg.index + 1, total: pg.pages })} className="flex items-center justify-between gap-3">
          <Button className="bg-indigo text-ink" disabled={pg.index === 0} onClick={() => setP(pg.index - 1)}>{t('status.prev')}</Button>
          <span className="text-sm text-ink-2">{t('status.page', { n: pg.index + 1, total: pg.pages })}</span>
          <Button className="bg-indigo text-ink" disabled={pg.index === pg.pages - 1} onClick={() => setP(pg.index + 1)}>{t('status.next')}</Button>
        </nav>
      )}

      <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-ink-2">
        {LEGEND.map((k) => (
          <li key={k}>{EMOJI[k]} {t(`status.cell.${k}` as MessageKey)}</li>
        ))}
        <li className="col-span-2">{t('status.legend.owner')}</li>
      </ul>
    </div>
  )
}

function People({ books, members, me, name }: { books: LibraryBook[]; members: Member[]; me: MemberId; name: (m: MemberId) => string }) {
  const [open, setOpen] = useState<MemberId | null>(null)
  const none = <p className="text-sm text-ink-2">{t('status.person.none')}</p>
  return (
    <ul className="flex flex-col gap-3">
      {members.map((m) => {
        const s = personSummary(books, m.id)
        const isOpen = open === m.id
        return (
          <li key={m.id} className={`rounded-lg bg-indigo p-4 ${m.id === me ? 'ring-2 ring-primary ring-inset' : ''}`}>
            <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : m.id)} className="flex min-h-11 w-full items-center gap-3 text-left">
              <Avatar id={m.id} name={m.name} members={members} />
              <span className="flex grow flex-col">
                <span className="font-bold">
                  {m.name} {m.id === me && <span className="text-xs text-ink-2">{t('status.person.me')}</span>}
                </span>
                <span className="text-sm text-ink-2">
                  {t('status.person.line', { read: s.read.length, hold: s.holding.length, wait: s.waiting.length })}
                </span>
              </span>
              <span aria-hidden="true" className="text-ink-3">{isOpen ? '–' : '+'}</span>
            </button>
            {isOpen && (
              <div className="mt-3 flex flex-col gap-1.5 border-t border-line pt-3 text-sm">
                <p className="text-xs text-ink-2">{t('status.person.holding')}</p>
                {s.holding.length ? s.holding.map((b) => <p key={b.id}>{b.title} <span className="text-xs text-ink-2">· {t(statusBadgeKey(b.state.book.status))}</span></p>) : none}
                <p className="mt-2 text-xs text-ink-2">{t('status.person.waiting')}</p>
                {s.waiting.length ? s.waiting.map((w) => <p key={w.book.id}>⏳ {w.book.title} <span className="text-xs text-ink-2">· {t('status.person.queue', { n: w.n })}</span></p>) : none}
                <p className="mt-2 text-xs text-ink-2">{t('status.person.read')}</p>
                {s.read.length ? <p>{s.read.map((r) => (r.separate ? `${r.book.title} ${t('status.person.separate')}` : r.book.title)).join(', ')}</p> : none}
                <p className="mt-2 text-xs text-ink-2">{t('status.person.owned')}</p>
                {s.owned.length
                  ? s.owned.map((b) => {
                      const { holder, passTo, owner, status } = b.state.book
                      return (
                        <p key={b.id}>
                          {b.title}{' '}
                          <span className="text-xs text-ink-2">
                            · {t(statusLineKey(status), { holder: name(holder), holderSubj: withSubject(name(holder)), to: passTo ? name(passTo) : '', owner: name(owner) })}
                          </span>
                        </p>
                      )
                    })
                  : none}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function Books({ books, members, name }: { books: LibraryBook[]; members: Member[]; name: (m: MemberId) => string }) {
  return (
    <ul className="flex flex-col divide-y divide-line rounded-lg bg-indigo px-4">
      {books.map((b) => {
        const read = members.filter((m) => Object.hasOwn(b.state.readers, m.id)).length
        const pct = members.length ? Math.round((read / members.length) * 100) : 0
        return (
          <li key={b.id}>
            <Link to={`/books/${b.id}`} className="flex min-h-11 items-center gap-3 py-3.5">
              <span className="w-11 shrink-0">
                <BookCover title={b.title} coverUrl={b.coverUrl} size="card" />
              </span>
              <span className="flex min-w-0 grow flex-col gap-1">
                <span className="flex items-center gap-2">
                  <b className="min-w-0 grow truncate">{b.title}</b>
                  <span className="shrink-0 rounded-lg bg-indigo-2 px-2 py-0.5 text-xs">{t(statusBadgeKey(b.state.book.status))}</span>
                </span>
                <span className="text-xs text-ink-2">{t('status.book.line', { owner: name(b.state.book.owner), n: passedThrough(b) })}</span>
                <span className="flex items-center gap-2">
                  <span className="h-1.5 grow overflow-hidden rounded-full bg-indigo-2">
                    <span className="block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                  </span>
                  <span className="text-xs text-ink-2">{read}/{members.length}</span>
                </span>
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

export function Status() {
  const lib = useLibrary()
  const me = useMe()
  const [view, setView] = useState<View>('grid')

  const failed = (lib.isError && !lib.data) || (me.isError && !me.data)
  const books = lib.data?.books
  const meId = me.data?.id
  const members = lib.data?.activeMembers ?? []
  const name = (m: MemberId) => lib.data?.name(m) ?? t('member.unknown')
  const stats = books ? statusStats(books) : null

  return (
    <>
      <OfflineBanner />
      <main className="flex flex-col gap-4 p-4">
        <div>
          <PageTitle title={t('status.title')} />
          <p className="text-sm text-ink-2">{t('status.sub')}</p>
        </div>

        {failed ? (
          <div className="flex flex-col items-start gap-3">
            <Note>{t('status.loadFailed')}</Note>
            <Button
              onClick={() => {
                void lib.refetch()
                void me.refetch()
              }}
            >
              {t('common.retry')}
            </Button>
          </div>
        ) : !books || !meId || !stats ? (
          <Note>{t('common.loading')}</Note>
        ) : (
          <>
            <dl className="grid grid-cols-3 gap-2 rounded-lg bg-indigo p-4 text-center">
              {([['circulating', stats.circulating], ['toHandOver', stats.toHandOver], ['month', stats.finishedThisMonth]] as const).map(([k, n]) => (
                // 숫자를 위에 고정: 이름이 두 줄로 꺾여도 숫자 높이는 셋이 같다
                <div key={k} data-testid={`stat-${k}`} className="flex flex-col justify-start gap-1">
                  <dt className="order-2 text-xs leading-tight text-balance text-ink-2">{t(`status.stat.${k}`)}</dt>
                  <dd className="order-1 text-3xl leading-none font-black">{n}</dd>
                </div>
              ))}
            </dl>

            <div role="radiogroup" aria-label={t('status.view.label')} className="grid grid-cols-3 gap-1 rounded-pill bg-indigo p-1">
              {VIEWS.map((v) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={view === v}
                  onClick={() => setView(v)}
                  className={`min-h-11 rounded-pill text-sm font-bold ${view === v ? 'bg-ink text-ink-dark' : 'text-ink-2'}`}
                >
                  {t(`status.view.${v}`)}
                </button>
              ))}
            </div>

            {books.length === 0 ? (
              <Note>{t('shelf.empty')}</Note>
            ) : view === 'grid' ? (
              <Grid books={books} members={members} me={meId} />
            ) : view === 'people' ? (
              <People books={books} members={members} me={meId} name={name} />
            ) : (
              <Books books={books} members={members} name={name} />
            )}
          </>
        )}
      </main>
    </>
  )
}
