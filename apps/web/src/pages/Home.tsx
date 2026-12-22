import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { BookActions } from '../components/BookActions'
import { BookCover } from '../components/BookCover'
import { OfflineBanner } from '../components/OfflineBanner'
import { ShippingBlock } from '../components/ShippingBlock'
import { Button, Note } from '../components/ui'
import { homeSections, isHomeEmpty } from '../domain/home'
import type { LibraryBook } from '../domain/library'
import { t } from '../i18n'
import { withSubject } from '../i18n/particle'
import { useLibrary, useMe, useShippingOf } from '../lib/queries'
import { PageTitle } from '../components/PageTitle'

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </section>
  )
}

function Card({ book, children }: { book: LibraryBook; children?: ReactNode }) {
  return (
    <li className="flex flex-col gap-3 rounded-lg bg-indigo p-3">
      <Link to={`/books/${book.id}`} className="flex min-h-11 w-full min-w-0 gap-3">
        <div className="w-16 shrink-0">
          <BookCover title={book.title} coverUrl={book.coverUrl} size="card" />
        </div>
        <span className="min-w-0 break-words line-clamp-2 self-start font-bold">{book.title}</span>
      </Link>
      {children && <div className="flex w-full min-w-0 flex-col gap-2">{children}</div>}
    </li>
  )
}

export function Home() {
  const lib = useLibrary()
  const me = useMe()
  const meId = me.data?.id
  const sections = lib.data && meId ? homeSections(lib.data, meId) : null
  const toIds = [...new Set((sections?.outgoing ?? []).map((g) => g.to))]
  const shipping = useShippingOf(toIds)

  const failed = (lib.isError && !lib.data) || (me.isError && !me.data)
  const nameOf = (id: string) => lib.data?.name(id) ?? t('member.unknown')

  return (
    <>
      <OfflineBanner />
      <main className="flex flex-col gap-6 p-4">
        <PageTitle title={t('home.title')} />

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
        ) : isHomeEmpty(sections) ? (
          <div className="flex flex-col items-start gap-3">
            <Note>{t('home.empty')}</Note>
            <Link to="/shelf" className="flex min-h-11 items-center rounded-pill bg-primary px-4 font-bold text-on-primary">
              {t('home.openShelf')}
            </Link>
          </div>
        ) : (
          <>
            {sections.incoming.length > 0 && (
              <Block title={t('home.receive.title')}>
                {sections.incoming.map((g) => {
                  const name = nameOf(g.from)
                  return (
                    <div key={g.from} className="flex flex-col gap-2">
                      <p className="text-ink-2">{t('home.receive.from', { from: name, fromSubj: withSubject(name) })}</p>
                      <ul className="flex flex-col gap-2">
                        {g.books.map((b) => (
                          <Card key={b.id} book={b}>
                            <BookActions book={b} me={meId} only={['receive']} />
                          </Card>
                        ))}
                      </ul>
                    </div>
                  )
                })}
              </Block>
            )}

            {sections.outgoing.length > 0 && (
              <Block title={t('home.send.title')}>
                {sections.outgoing.map((g) => {
                  const name = nameOf(g.to)
                  return (
                    <div key={`${g.to}|${g.toOwner}`} className="flex flex-col gap-2">
                      <p className="font-bold">{t(g.toOwner ? 'home.send.toOwner' : 'home.send.to', { to: name })}</p>
                      <ul className="flex flex-col gap-2">
                        {g.books.map((b) => (
                          <Card key={b.id} book={b} />
                        ))}
                      </ul>
                      {shipping.isError ? (
                        <div className="flex flex-col items-start gap-2">
                          <Note>{t('error.unknown')}</Note>
                          <Button onClick={() => void shipping.refetch()}>{t('common.retry')}</Button>
                        </div>
                      ) : shipping.data === undefined ? (
                        <Note>{t('common.loading')}</Note>
                      ) : (
                        <ShippingBlock name={name} shipping={shipping.data.get(g.to) ?? null} />
                      )}
                      <Note>{t('home.send.wait', { to: name, toSubj: withSubject(name) })}</Note>
                    </div>
                  )
                })}
              </Block>
            )}

            {sections.reading.length > 0 && (
              <Block title={t('home.reading.title')}>
                <ul className="flex flex-col gap-2">
                  {sections.reading.map((b) => (
                    <Card key={b.id} book={b}>
                      <BookActions book={b} me={meId} only={['finish']} />
                    </Card>
                  ))}
                </ul>
              </Block>
            )}

            {sections.holding.length > 0 && (
              <Block title={t('home.holding.title')}>
                <ul className="flex flex-col gap-2">
                  {sections.holding.map((b) => (
                    <Card key={b.id} book={b}>
                      <Note>{t('home.holding.line')}</Note>
                    </Card>
                  ))}
                </ul>
              </Block>
            )}

            {sections.waiting.length > 0 && (
              <Block title={t('home.waiting.title')}>
                <ul className="flex flex-col gap-2">
                  {sections.waiting.map((w) => (
                    <Card key={w.book.id} book={w.book}>
                      <Note>{t('home.waiting.position', { n: w.position })}</Note>
                    </Card>
                  ))}
                </ul>
              </Block>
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
