import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { BookActions } from '../components/BookActions'
import { BookCover } from '../components/BookCover'
import { OfflineBanner } from '../components/OfflineBanner'
import { Button, Note, Section } from '../components/ui'
import { availableActions } from '../domain/actions'
import { eventSentence } from '../domain/eventLog'
import { journey } from '../domain/journey'
import type { LibraryBook } from '../domain/library'
import { statusLineKey } from '../domain/shelf'
import type { MemberId } from '../domain/types'
import { t } from '../i18n'
import { withSubject } from '../i18n/particle'
import { formatSeoulMonthDay } from '../lib/date'
import { useBookEvents, useLibrary, useMe } from '../lib/queries'

function BackBar() {
  const navigate = useNavigate()
  const location = useLocation()
  // 처음 연 화면이면 되돌아갈 곳이 없으니 책장으로.
  const back = () => (location.key === 'default' ? navigate('/shelf') : navigate(-1))
  return (
    <button type="button" onClick={back} aria-label={t('book.back')} className="min-h-11 self-start px-1 text-ink-2">
      ← {t('book.back')}
    </button>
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

function Detail({ book, me, name }: { book: LibraryBook; me: MemberId; name: (m: MemberId) => string }) {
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
  const j = journey(book)
  const note = availableActions(book.state, me).note
  const ownerLabel = (m: MemberId) => (m === owner ? t('book.journey.owner', { name: name(m) }) : name(m))

  return (
    <main className="flex flex-col gap-4 p-4">
      <BackBar />
      {notice && <Note>{notice}</Note>}
      <div className="flex flex-col items-center gap-3">
        <BookCover title={book.title} coverUrl={book.coverUrl} size="large" />
        <h1 className="text-center text-2xl font-bold">{book.title}</h1>
        {(book.author || book.publisher) && (
          <p className="text-center text-sm text-ink-2">{[book.author, book.publisher].filter(Boolean).join(' · ')}</p>
        )}
      </div>

      <p className="rounded-lg bg-indigo-2 p-3 text-center text-xl font-bold">
        {owner === me ? t('book.ownerMine') : t('book.owner', { name: name(owner) })}
      </p>

      <div className="flex flex-col gap-1">
        <p className="font-bold">
          {t(statusLineKey(status), { holder: name(holder), holderSubj: withSubject(name(holder)), to: passTo ? name(passTo) : '', owner: name(owner) })}
        </p>
        {note && <p className="text-sm text-ink-2">{t(`book.note.${note}`)}</p>}
      </div>

      <BookActions book={book} me={me} />

      <Section title={t('book.journey')}>
        <ol aria-label={t('book.journey')} className="flex flex-col gap-1">
          <li>🏠 {t('book.journey.owner', { name: name(j.owner) })}</li>
          {j.readers.map((m, i) => (
            <li key={`${m}-${i}`}>{ownerLabel(m)}</li>
          ))}
          {j.now?.kind === 'reading' && <li>{t('book.journey.reading', { name: name(j.now.holder) })}</li>}
          {j.now?.kind === 'passing' && (
            <li>{t('book.journey.passing', { name: name(j.now.holder), to: name(j.now.to) })}</li>
          )}
          {j.now?.kind === 'holding' && <li>{t('book.journey.holding', { name: name(j.now.holder) })}</li>}
          {j.waiting.length > 0 && <li>{t('book.journey.waiting', { names: j.waiting.map(name).join(', ') })}</li>}
        </ol>
      </Section>

      <Section title={t('book.readers')}>
        {book.reads.length === 0 ? (
          <Note>{t('book.readers.none')}</Note>
        ) : (
          <ul aria-label={t('book.readers')} className="flex flex-col gap-1">
            {book.reads.map((r) => (
              <li key={r.member}>
                {name(r.member)}
                {r.via === 'SEPARATE' && <span className="ml-2 text-xs text-ink-3">{t('book.readSeparately')}</span>}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t('book.log')}>
        <button
          type="button"
          aria-expanded={logOpen}
          onClick={() => setLogOpen((o) => !o)}
          className="min-h-11 self-start text-ink-2 underline"
        >
          {logOpen ? t('book.log.hide') : t('book.log.show')}
        </button>
        {logOpen && <EventLog id={book.id} name={name} />}
      </Section>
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
      {book ? <Detail book={book} me={me.data.id} name={name} /> : <NotFound />}
    </>
  )
}
