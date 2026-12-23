import { useEffect, useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { BookActions } from '../components/BookActions'
import { Avatar } from '../components/Avatar'
import { BackIconButton } from '../components/BackIconButton'
import { BookCover } from '../components/BookCover'
import { StatusBadge } from '../components/StatusBadge'
import { OfflineBanner } from '../components/OfflineBanner'
import { Button, Note } from '../components/ui'
import { availableActions } from '../domain/actions'
import { everyoneRead } from '../domain/completion'
import { eventSentence } from '../domain/eventLog'
import { genreTags } from '../domain/genre'
import { journeyChain, type ChainChip } from '../domain/journey'
import type { LibraryBook } from '../domain/library'
import { statusLineKey } from '../domain/shelf'
import type { BookStatus, MemberId } from '../domain/types'
import { currentLocale, t } from '../i18n'
import { withSubject } from '../i18n/particle'
import { formatSeoulMonthDay } from '../lib/date'
import { useBookEvents, useKdcClasses, useLibrary, useMe } from '../lib/queries'

function BackBar() {
  const navigate = useNavigate()
  const location = useLocation()
  // 처음 연 화면이면 되돌아갈 곳이 없으니 책장으로.
  const back = () => (location.key === 'default' ? navigate('/shelf') : navigate(-1))
  return (
    <BackIconButton onClick={back} />
  )
}

function NotFound() {
  const navigate = useNavigate()
  return (
    <main className="flex flex-col items-start gap-3 p-4">
      <Note>{t('book.notFound')}</Note>
      <Button onClick={() => navigate('/shelf')}>{t('book.toShelf')}</Button>
    </main>
  )
}

function EventLog({ id, name }: { id: number; name: (m: MemberId) => string }) {
  const events = useBookEvents(id)
  if (events.isError) return <Note>{t('book.log.loadFailed')}</Note>
  if (!events.data) return <Note>{t('common.loading')}</Note>
  if (events.data.length === 0) return <Note>{t('book.log.empty')}</Note>
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {events.data.map((e) => {
        const s = eventSentence(e, name)
        return (
          <li key={e.id}>
            <span className="text-ink-3">{formatSeoulMonthDay(e.created_at)}</span> {t(s.key, s.vars)}
          </li>
        )
      })}
    </ul>
  )
}

// 상태 한 줄 앞 그림 (시안 statusLine)
const STATUS_EMOJI: Record<BookStatus, string> = {
  READING: '📖', READY_TO_PASS: '📦', IN_TRANSIT: '🚚', RETURNING: '🏠', HOLDING: '☕', AT_HOME: '🗄️', ARCHIVED: '📦',
}

type Members = readonly { id: MemberId }[]

function Chip({ m, name, members, className = '', children }: { m: MemberId; name: string; members: Members; className?: string; children?: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-pill py-1.5 pr-2.5 pl-1.5 text-[13px] font-bold ${className}`}>
      <Avatar id={m} name={name} members={members} size="sm" />
      {name}
      {children}
    </span>
  )
}

const CHIP_STYLE: Record<ChainChip['tag'], string> = {
  path: 'bg-indigo-2',
  now: 'bg-primary text-on-primary',
  next: 'outline-2 outline-dashed outline-magenta',
  wait: 'bg-indigo-2 opacity-55',
}

function chipLabel(c: ChainChip): string {
  const parts = [c.owner ? t('book.chip.owner') : '']
  if (c.tag === 'now') parts.push(` · ${t('book.chip.now')}`)
  if (c.tag === 'next') parts.push(` · ${t('book.chip.next')}`)
  if (c.tag === 'wait') parts.push(` · ${t('book.chip.wait', { n: c.n ?? 0 })}`)
  return parts.join('')
}

function Detail({ book, me, name, members }: { book: LibraryBook; me: MemberId; name: (m: MemberId) => string; members: Members }) {
  const [logOpen, setLogOpen] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  // 등록 직후 안내는 한 번만. 화면에 담아 두고 state 는 비운다.
  const [notice] = useState(() =>
    (location.state as { notice?: string } | null)?.notice === 'register.done' ? t('register.done') : null,
  )
  useEffect(() => {
    if (notice) navigate(location.pathname, { replace: true, state: null })
  }, [notice, navigate, location.pathname])
  const { status, owner, holder, passTo } = book.state.book
  const chain = journeyChain(book)
  const note = availableActions(book.state, me).note
  const kdc = useKdcClasses()
  const genres = kdc.data ? genreTags(book.kdcCode, kdc.data, currentLocale()) : []
  const done = everyoneRead(book.state.readers, members.map((m) => m.id))
  const readCount = members.filter((m) => Object.hasOwn(book.state.readers, m.id)).length

  return (
    <main className="flex flex-col gap-4 p-4">
      <BackBar />
      {notice && <Note>{notice}</Note>}
      <div className="flex flex-col items-center text-center">
        <div className="drop-shadow-[0_24px_40px_color-mix(in_srgb,var(--magenta)_35%,transparent)]">
          <BookCover title={book.title} coverUrl={book.coverUrl} size="large" />
        </div>
        {done && <span className="mt-4 rounded-pill bg-green px-3 py-1 text-xs font-extrabold text-ink-dark">{t('book.everyoneRead')}</span>}
        <h1 className="mt-5 text-[32px] leading-tight font-black tracking-tight">{book.title}</h1>
        <p className="mt-1 text-ink-2">
          {book.author && <>{book.author} · </>}
          <span>{owner === me ? t('book.ownerMine') : t('book.owner', { name: name(owner) })}</span>
        </p>
        {genres.length > 0 && (
          <ul aria-label={t('book.genre')} className="mt-3 flex flex-wrap justify-center gap-2">
            {genres.map((g) => (
              <li key={g} className="rounded-pill bg-indigo px-3 py-1 text-xs font-bold text-ink-2">{g}</li>
            ))}
          </ul>
        )}
      </div>

      <div data-testid="status-line" className="flex items-center gap-3 rounded-[20px] bg-indigo px-[18px] py-4 font-bold">
        <span aria-hidden="true" className="text-[26px]">{STATUS_EMOJI[status]}</span>
        <span className="flex grow flex-col">
          <span>
            {t(statusLineKey(status), { holder: name(holder), holderSubj: withSubject(name(holder)), to: passTo ? name(passTo) : '', owner: name(owner) })}
          </span>
          {note && <span className="text-sm font-normal text-ink-2">{t(`book.note.${note}`)}</span>}
        </span>
        <StatusBadge status={status} />
      </div>

      <BookActions book={book} me={me} />

      <section className="flex flex-col gap-2">
        <h2 className="mt-2 font-bold">{t('book.journey')}</h2>
        <ol aria-label={t('book.journey')} className="flex flex-wrap items-center gap-1.5">
          {chain.map((c, i) => (
            <li key={`${c.member}-${c.tag}-${i}`} className="flex items-center gap-1.5">
              {i > 0 && <span aria-hidden="true" className="text-xs text-ink-3">→</span>}
              <Chip m={c.member} name={name(c.member)} members={members} className={CHIP_STYLE[c.tag]}>
                {chipLabel(c)}
              </Chip>
            </li>
          ))}
        </ol>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="mt-2 font-bold">
          {t('book.readers')} <span className="ml-1 text-magenta">{readCount}/{members.length}</span>
        </h2>
        {book.reads.length === 0 ? (
          <Note>{t('book.readers.none')}</Note>
        ) : (
          <ul aria-label={t('book.readers')} className="flex flex-wrap gap-2.5">
            {book.reads.map((r) => (
              <li key={r.member}>
                <Chip m={r.member} name={name(r.member)} members={members} className="bg-indigo-2">
                  {r.via === 'SEPARATE' && <span className="ml-1 text-xs font-normal text-ink-3">{t('book.readSeparately')}</span>}
                </Chip>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-2 rounded-lg bg-indigo">
        <button
          type="button"
          aria-expanded={logOpen}
          onClick={() => setLogOpen((o) => !o)}
          className="flex min-h-11 w-full items-center justify-between px-5 py-4 font-bold"
        >
          {t('book.log')}
          <span aria-hidden="true" className="text-xl leading-none text-ink-2">{logOpen ? '–' : '+'}</span>
        </button>
        {logOpen && (
          <div className="px-5 pb-4 text-ink-2">
            <EventLog id={book.id} name={name} />
          </div>
        )}
      </section>
    </main>
  )
}

export function BookDetail() {
  const params = useParams()
  const lib = useLibrary()
  const me = useMe()

  // 이미 보이던 화면은 새로고침이 실패해도 그대로 둔다.
  if ((lib.isError && !lib.data) || (me.isError && !me.data)) {
    return (
      <main className="flex flex-col items-start gap-3 p-4">
        <Note>{t('book.loadFailed')}</Note>
        <Button
          onClick={() => {
            void lib.refetch()
            void me.refetch()
          }}
        >
          {t('common.retry')}
        </Button>
      </main>
    )
  }
  if (!lib.data || !me.data) return <Note>{t('common.loading')}</Note>

  const id = /^\d+$/.test(params.id ?? '') ? Number(params.id) : NaN
  const book = lib.data.byId.get(id)
  const library = lib.data
  const name = (m: MemberId) => library.name(m) ?? t('member.unknown')
  return (
    <>
      <OfflineBanner />
      {book ? <Detail book={book} me={me.data.id} name={name} members={library.activeMembers} /> : <NotFound />}
    </>
  )
}
