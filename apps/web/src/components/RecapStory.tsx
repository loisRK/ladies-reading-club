import { useEffect, useState, type ReactNode } from 'react'
import type { YearRecap } from '../domain/recap'
import { t } from '../i18n'
import { BookCover } from './BookCover'

// 표지 모음의 기울기 (시안 그대로, 장식)
const TILT = ['-rotate-3', 'rotate-2', '-rotate-2', 'rotate-3', 'rotate-1', '-rotate-3', 'rotate-3', '-rotate-2', '-rotate-1', 'rotate-2', '-rotate-3', 'rotate-1']

function Big({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-8xl leading-none font-black tracking-tight">{children}</p>
}

/** 12월 결산 스토리. 화면을 누르면 다음 장면, 마지막에서 누르면 닫힘. ✕·Escape로 닫기 */
export function RecapStory({ recap, myName, handoffs, onClose }: { recap: YearRecap; myName: string; handoffs: number | null; onClose: () => void }) {
  const [i, setI] = useState(0)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const slides: ReactNode[] = [
    <>
      <p className="text-2xl font-bold">{t('recap.s1.lead', { year: recap.year })}</p>
      <Big>{recap.bookCount}</Big>
      <p className="mt-2 text-3xl font-extrabold">{t('recap.s1.tail')}</p>
    </>,
    <>
      <p className="text-2xl font-bold">{t('recap.s2.lead')}</p>
      <div className="my-6 grid grid-cols-4 gap-2">
        {recap.books.map((b, k) => (
          <div key={b.id} className={`w-[70px] ${TILT[k % TILT.length] ?? ''}`}>
            <BookCover title={b.title} coverUrl={b.coverUrl} size="card" />
          </div>
        ))}
      </div>
      <p className="text-lg font-bold opacity-90">
        {handoffs === null
          ? t('recap.s2.statsShort', { books: recap.bookCount, people: recap.readerCount })
          : t('recap.s2.stats', { books: recap.bookCount, people: recap.readerCount, handoffs })}
      </p>
    </>,
    recap.top && (
      <>
        <p className="text-2xl font-bold">{t('recap.s3.lead')}</p>
        <div className="my-6 w-[150px] -rotate-3">
          <BookCover title={recap.top.book.title} coverUrl={recap.top.book.coverUrl} size="card" />
        </div>
        <p className="text-3xl font-extrabold">{recap.top.book.title}</p>
        <p className="mt-1.5 text-lg font-bold opacity-85">
          {recap.top.everyone ? t('recap.s3.everyone') : t('recap.s3.readers', { n: recap.top.readers })}
        </p>
      </>
    ),
    <>
      <p className="text-2xl font-bold">{t('recap.s4.lead', { name: myName, year: recap.year })}</p>
      {recap.mine.rank === null ? (
        <p className="mt-6 text-3xl font-extrabold">{t('recap.s4.none')}</p>
      ) : (
        <>
          <Big>{recap.mine.count}</Big>
          <p className="mt-2 text-3xl font-extrabold">{t('recap.s4.tail', { rank: recap.mine.rank })}</p>
          <p className="mt-5 text-lg font-bold opacity-85">{t('recap.s4.share')}</p>
        </>
      )}
    </>,
  ].filter(Boolean)

  const advance = () => (i + 1 < slides.length ? setI(i + 1) : onClose())

  return (
    <div role="dialog" aria-modal="true" aria-label={t('recap.label', { year: recap.year })} className="fixed inset-0 z-50 bg-[image:var(--grad)] text-ink">
      <div className="mx-auto flex h-full max-w-md flex-col px-6 pt-[calc(var(--top-inset)+12px)] pb-[calc(env(safe-area-inset-bottom)+20px)]">
        <div className="flex items-center gap-3">
          <div className="flex grow gap-1" aria-hidden="true">
            {slides.map((_, k) => (
              <span key={k} className={`h-1 grow rounded-full ${k <= i ? 'bg-ink' : 'bg-ink/30'}`} />
            ))}
          </div>
          <button type="button" aria-label={t('recap.close')} onClick={onClose} className="grid size-11 place-items-center text-2xl font-bold">
            ✕
          </button>
        </div>
        <button type="button" aria-label={t('recap.tap')} onClick={advance} className="flex grow flex-col items-start justify-center text-left">
          {slides[i]}
        </button>
        <p className="text-center text-xs text-ink/75" aria-hidden="true">
          {t('recap.tap')}
        </p>
      </div>
    </div>
  )
}
