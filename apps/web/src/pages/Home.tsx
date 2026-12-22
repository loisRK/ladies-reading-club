import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Avatar } from '../components/Avatar'
import { BookActions } from '../components/BookActions'
import { BookCover } from '../components/BookCover'
import { RecapStory } from '../components/RecapStory'
import { OfflineBanner } from '../components/OfflineBanner'
import { ShippingBlock } from '../components/ShippingBlock'
import { Button, Note } from '../components/ui'
import { homeSections, isHomeEmpty, isSent, nextReader, todoCount } from '../domain/home'
import type { LibraryBook } from '../domain/library'
import { showRecapCard, yearRecap } from '../domain/recap'
import { statusBadgeKey, statusLineKey } from '../domain/shelf'
import type { MemberId } from '../domain/types'
import { currentLocale, t, type MessageKey } from '../i18n'
import { withSubject } from '../i18n/particle'
import { formatSeoulFullDate } from '../lib/date'
import { markReceived, markSent } from '../lib/books'
import { qk, useLibrary, useMe, useReceiveCount, useShippingOf } from '../lib/queries'
import { useBookAction } from '../components/useBookAction'

/** 칸 제목 (시안 .sec-h) + 개수 동그라미 */
function Block({ title, count, muted, children }: { title: string; count?: number; muted?: boolean; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className={`flex items-center gap-2 font-extrabold ${muted ? 'text-base text-ink-2' : 'text-[19px]'}`}>
        <span>{title}</span>
        {count !== undefined && <span className="rounded-lg bg-magenta px-2 text-[13px] font-bold text-ink">{count}</span>}
      </h2>
      {children}
    </section>
  )
}

/** 시안 .task 카드 */
function Task({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3.5 rounded-lg bg-indigo p-4">{children}</div>
}

function TaskHead({ avatar, title, line }: { avatar: ReactNode; title: string; line: string }) {
  return (
    <div className="flex items-center gap-2.5">
      {avatar}
      <div className="min-w-0 grow">
        <p className="font-bold">{title}</p>
        <p className="text-sm text-ink-2">{line}</p>
      </div>
    </div>
  )
}

function Cover({ book, w }: { book: LibraryBook; w: string }) {
  return (
    <div className={`${w} shrink-0`}>
      <BookCover title={book.title} coverUrl={book.coverUrl} size="card" />
    </div>
  )
}

/** 작은 줄: 표지 + 제목 + 보조 줄. 누르면 상세 */
function Mini({ book, sub, cover = 'w-10', right }: { book: LibraryBook; sub: string; cover?: string; right?: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <Link to={`/books/${book.id}`} aria-label={book.title} className="flex min-h-11 min-w-0 grow items-center gap-3">
        <Cover book={book} w={cover} />
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-bold">{book.title}</span>
          <span className="truncate text-xs text-ink-2">{sub}</span>
        </span>
      </Link>
      {right}
    </div>
  )
}

/** 묶음 버튼: 여러 권을 한 번에 ([보냈어요] / [모두 받았어요]) */
function GroupButton({ ids, label, call, doneKey }: { ids: number[]; label: MessageKey; call: () => Promise<void>; doneKey?: MessageKey }) {
  const qc = useQueryClient()
  const { busy, failure, done, run } = useBookAction(ids[0] ?? 0)
  async function press() {
    // 여러 권이라 첫 책 말고 나머지 책의 기록도 새로 읽는다
    if (await run(call, doneKey)) {
      await Promise.all(ids.map((id) => qc.invalidateQueries({ queryKey: qk.bookEvents(id) }))).catch(() => undefined)
    }
  }
  return (
    <div className="flex flex-col gap-2">
      <Button className="w-full text-lg" disabled={busy} onClick={() => void press()}>
        {t(label)}
      </Button>
      {failure && <Note>{failure}</Note>}
      {done && <Note>{done}</Note>}
    </div>
  )
}

export function Home() {
  const lib = useLibrary()
  const me = useMe()
  const meId = me.data?.id
  const sections = lib.data && meId ? homeSections(lib.data, meId) : null
  const toIds = [...new Set((sections?.outgoing ?? []).map((g) => g.to))]
  const shipping = useShippingOf(toIds)
  const recap = lib.data && meId ? yearRecap(lib.data, meId) : null
  const recapShown = recap !== null && showRecapCard(recap)
  const [storyOpen, setStoryOpen] = useState(false)
  const handoffs = useReceiveCount(recap?.year ?? '', recapShown)

  const failed = (lib.isError && !lib.data) || (me.isError && !me.data)
  const nameOf = (id: MemberId) => lib.data?.name(id) ?? t('member.unknown')
  const members = lib.data?.activeMembers ?? []
  const avatar = (id: MemberId, size?: 'sm' | 'md') => <Avatar id={id} name={nameOf(id)} members={members} size={size} />
  const ownerLine = (b: LibraryBook) => (b.state.book.owner === meId ? t('book.ownerMine') : t('book.owner', { name: nameOf(b.state.book.owner) }))
  const statusLine = (b: LibraryBook) => {
    const { holder, passTo, owner, status } = b.state.book
    return t(statusLineKey(status), { holder: nameOf(holder), holderSubj: withSubject(nameOf(holder)), to: passTo ? nameOf(passTo) : '', owner: nameOf(owner) })
  }

  const greeting = (n: number) => {
    const text = t(n === 1 ? 'home.greetingOne' : 'home.greeting', { name: me.data?.displayName ?? '' })
    const [before, after] = text.split('{n}')
    return (
      <h1 className="whitespace-pre-line text-[38px] leading-[1.1] font-black tracking-tight">
        {before}
        <span className="bg-[image:var(--grad)] bg-clip-text text-5xl text-transparent">{n}</span>
        {after}
      </h1>
    )
  }

  return (
    <>
      <OfflineBanner />
      <main className="flex flex-col gap-6 p-4">
        <header className="flex flex-col gap-1.5">
          <p className="text-xs font-bold tracking-wider text-ink-2 uppercase">{formatSeoulFullDate(new Date(), currentLocale())}</p>
          {sections && meId ? (
            greeting(todoCount(sections))
          ) : failed ? (
            <h1 className="text-[38px] leading-[1.1] font-black tracking-tight">{t('home.title')}</h1>
          ) : (
            // 불러오는 동안: '할 일' 글자를 잠깐 보였다 바꾸지 않고, 인사말 두 줄 자리만 잡아 둔다
            <h1 data-testid="greeting-placeholder" className="text-[38px] leading-[1.1] font-black tracking-tight">
              <span className="sr-only">{t('home.title')}</span>
              <span aria-hidden="true" className="block h-[2lh] w-2/3 animate-pulse rounded-lg bg-indigo" />
            </h1>
          )}
        </header>

        {recap && recapShown && (
          <button
            type="button"
            onClick={() => setStoryOpen(true)}
            className="relative flex flex-col items-start overflow-hidden rounded-[28px] bg-magenta p-6 text-left text-ink"
          >
            <span className="text-[13px] font-extrabold opacity-85">{t('home.recap.only')}</span>
            <span className="mt-1 text-2xl leading-tight font-extrabold whitespace-pre-line">{t('home.recap.title', { year: recap.year })}</span>
            <span className="mt-2.5 text-[15px] font-bold">{t('home.recap.go')}</span>
            <span aria-hidden="true" className="absolute -right-1.5 -bottom-6 flex -rotate-12 gap-1.5">
              {recap.books.slice(0, 2).map((b) => (
                <span key={b.id} className="w-14">
                  <BookCover title={b.title} coverUrl={b.coverUrl} size="card" />
                </span>
              ))}
            </span>
          </button>
        )}
        {recap && storyOpen && (
          <RecapStory recap={recap} myName={me.data?.displayName ?? ''} handoffs={handoffs.data ?? null} onClose={() => setStoryOpen(false)} />
        )}

        {failed ? (
          <div className="flex flex-col items-start gap-3">
            <Note>{t('home.loadFailed')}</Note>
            <Button
              onClick={() => {
                void lib.refetch()
                void me.refetch()
              }}
            >
              {t('common.retry')}
            </Button>
          </div>
        ) : !sections || !meId ? (
          <Note>{t('common.loading')}</Note>
        ) : (
          <>
            {sections.incoming.length > 0 && (
              <Block title={t('home.receive.title')} count={sections.incoming.reduce((n, g) => n + g.books.length, 0)}>
                {sections.incoming.map((g) => {
                  const name = nameOf(g.from)
                  const sent = g.books.some((b) => b.state.book.status === 'IN_TRANSIT')
                  return (
                    <Task key={g.from}>
                      <TaskHead
                        avatar={avatar(g.from)}
                        title={t('home.receive.from', { from: name, fromSubj: withSubject(name) })}
                        line={t(sent ? 'home.receive.sent' : 'home.receive.notSent')}
                      />
                      {g.books.length === 1 ? (
                        g.books.map((b) => (
                          <div key={b.id} className="flex flex-col gap-2">
                            <Mini book={b} sub={`${ownerLine(b)} · ${t(statusBadgeKey(b.state.book.status))}`} />
                            <BookActions book={b} me={meId} only={['receive']} />
                          </div>
                        ))
                      ) : (
                        <>
                          {g.books.map((b) => (
                            <Mini key={b.id} book={b} sub={`${ownerLine(b)} · ${t(statusBadgeKey(b.state.book.status))}`} />
                          ))}
                          <GroupButton
                            ids={g.books.map((b) => b.id)}
                            label="home.receive.all"
                            doneKey="book.done.receive"
                            call={() => markReceived(g.books.map((b) => b.id))}
                          />
                        </>
                      )}
                    </Task>
                  )
                })}
              </Block>
            )}

            {sections.outgoing.length > 0 && (
              <Block title={t('home.send.title')} count={sections.outgoing.reduce((n, g) => n + g.books.filter((b) => !isSent(b)).length, 0) || undefined}>
                {sections.outgoing.map((g) => {
                  const name = nameOf(g.to)
                  const n = g.books.length
                  const pending = g.books.filter((b) => !isSent(b))
                  return (
                    <Task key={`${g.to}|${g.toOwner}`}>
                      <TaskHead
                        avatar={avatar(g.to)}
                        title={t(g.toOwner ? 'home.send.toOwner' : 'home.send.to', { to: name })}
                        line={t(g.toOwner ? 'home.send.returnCount' : 'home.send.count', { n })}
                      />
                      {g.books.map((b) => (
                        <Mini key={b.id} book={b} sub={isSent(b) ? t('home.send.sentLine', { to: name, toSubj: withSubject(name) }) : ownerLine(b)} />
                      ))}
                      {pending.length === 0 ? (
                        <p className="rounded-sm bg-indigo-2 px-3 py-2.5 text-center text-sm font-semibold text-ink-2">
                          {t('home.send.wait', { to: name, toSubj: withSubject(name) })}
                        </p>
                      ) : shipping.isError ? (
                        <div className="flex flex-col items-start gap-2">
                          <Note>{t('error.unknown')}</Note>
                          <Button onClick={() => void shipping.refetch()}>{t('common.retry')}</Button>
                        </div>
                      ) : shipping.data === undefined ? (
                        <Note>{t('common.loading')}</Note>
                      ) : (
                        <ShippingBlock name={name} shipping={shipping.data.get(g.to) ?? null} />
                      )}
                      {pending.length > 0 && (
                        <GroupButton ids={pending.map((b) => b.id)} label="book.action.send" call={() => markSent(pending.map((b) => b.id), g.to)} />
                      )}
                    </Task>
                  )
                })}
              </Block>
            )}

            {sections.reading.length > 0 && (
              <Block title={t('home.reading.title')}>
                {sections.reading.map((b) => {
                  const next = nextReader(b)
                  return (
                    <Task key={b.id}>
                      <Link to={`/books/${b.id}`} aria-label={b.title} className="flex min-h-11 gap-3">
                        <Cover book={b} w="w-[72px]" />
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="line-clamp-2 font-bold">{b.title}</span>
                          <span className="text-sm text-ink-2">{ownerLine(b)}</span>
                          <span className="mt-2 flex items-center gap-1.5 text-sm text-ink-2">
                            {next ? (
                              <>
                                {t('home.reading.next')} {avatar(next, 'sm')} <b className="text-ink">{nameOf(next)}</b>
                              </>
                            ) : (
                              t('home.reading.noNext')
                            )}
                          </span>
                        </span>
                      </Link>
                      {!next && b.state.book.owner !== meId && (
                        <p className="flex gap-2 rounded-sm bg-indigo-2 px-3 py-2.5 text-[13px] leading-snug text-ink-2">
                          <span aria-hidden="true">☕</span>
                          <span>{t('home.reading.keepHint')}</span>
                        </p>
                      )}
                      <BookActions book={b} me={meId} only={['finish']} />
                    </Task>
                  )
                })}
              </Block>
            )}

            {sections.resting.length > 0 && (
              <Block title={t('home.resting.title')}>
                {sections.resting.map((b) => {
                  const holder = nameOf(b.state.book.holder)
                  return (
                    <Task key={b.id}>
                      <Mini book={b} cover="w-12" sub={t('home.resting.line', { holder, holderSubj: withSubject(holder) })} />
                      <BookActions book={b} me={meId} only={['reclaim']} />
                    </Task>
                  )
                })}
              </Block>
            )}

            {sections.waiting.length > 0 && (
              <Block title={t('home.waiting.title')}>
                <ul className="flex flex-col divide-y divide-line rounded-lg bg-indigo px-4 py-1">
                  {sections.waiting.map((w) => (
                    <li key={w.book.id} className="py-2">
                      <Mini
                        book={w.book}
                        sub={statusLine(w.book)}
                        right={
                          <span className="shrink-0 rounded-pill bg-magenta px-2.5 py-0.5 text-xs font-bold text-ink">
                            {t('home.waiting.badge', { n: w.position })}
                          </span>
                        }
                      />
                    </li>
                  ))}
                </ul>
              </Block>
            )}

            {sections.holding.length > 0 && (
              <Block title={t('home.holding.title')} muted>
                <ul className="flex flex-col rounded-lg bg-indigo px-4 py-2">
                  {sections.holding.map((b) => (
                    <li key={b.id}>
                      <Mini book={b} cover="w-8" sub={`${ownerLine(b)} · ${t('home.holding.line')}`} />
                    </li>
                  ))}
                </ul>
              </Block>
            )}

            {isHomeEmpty(sections) && (
              <div className="flex flex-col items-center gap-2 rounded-lg bg-indigo px-6 py-9 text-center">
                <span aria-hidden="true" className="text-5xl">
                  🌙
                </span>
                <p className="text-xl font-bold">{t('home.empty')}</p>
                <p className="text-ink-2">{t('home.emptyBody')}</p>
                <Link to="/shelf" className="mt-3 flex min-h-11 items-center rounded-pill bg-primary px-5 font-bold text-on-primary">
                  {t('home.openShelf')}
                </Link>
              </div>
            )}
          </>
        )}

        {/* 0단계 전용: 홈 화면 앱엔 주소창이 없어서 /check 로 갈 길이 필요함. 관리자에게만 */}
        {me.data?.role === 'admin' && (
          <a href="/check" className="inline-flex min-h-11 items-center self-start rounded-pill bg-indigo px-4 text-sm text-ink">
            {t('home.openCheck')}
          </a>
        )}
      </main>
    </>
  )
}
