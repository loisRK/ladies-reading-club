import { myShelf } from '../domain/spine'
import { t } from '../i18n'
import { useLibrary, useMe } from '../lib/queries'
import { SpineShelf } from './SpineShelf'
import { Note } from './ui'

/** "나" 화면 맨 위 내 책장. 책 목록·내 정보를 못 받았거나 받는 중이면 아무것도 그리지 않는다. */
export function MyShelf() {
  const lib = useLibrary()
  const me = useMe()
  if (!lib.data || !me.data) return null
  const { books, thisYear, total } = myShelf(lib.data.books, me.data.id)
  return (
    <section className="flex flex-col gap-3 rounded-lg bg-indigo py-4">
      <div className="flex items-baseline justify-between gap-3 px-4">
        <h2 className="text-lg font-bold">{t('me.shelf.title')}</h2>
        <p className="text-sm text-ink-2">{t('me.shelf.count', { year: thisYear, total })}</p>
      </div>
      <SpineShelf books={books} scale={0.75} empty={<div className="px-4 pb-2"><Note>{t('me.shelf.empty')}</Note></div>} />
    </section>
  )
}
