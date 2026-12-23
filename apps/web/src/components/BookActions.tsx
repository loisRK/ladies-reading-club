import { useState } from 'react'
import { useNavigate } from 'react-router'
import { availableActions, type UiAction } from '../domain/actions'
import type { LibraryBook } from '../domain/library'
import type { MemberId } from '../domain/types'
import { t, type MessageKey } from '../i18n'
import {
  archiveBook, cancelRequest, finishReading, markReadSeparately, markReceived, markSent, reclaimBook, requestBook,
} from '../lib/books'
import { seoulToday } from '../lib/date'
import { BookInfoForm } from './BookInfoForm'
import { FindInfoPanel } from './FindInfoPanel'
import { useBookAction } from './useBookAction'
import { Button, Note, inputClass } from './ui'

/** 두 번째 단계가 필요한 버튼. 나머지는 누르면 바로 실행. */
type Step = 'cancel' | 'archive' | 'finish' | 'separate' | 'edit' | 'findInfo'

const LABEL: Record<UiAction, MessageKey> = {
  finish: 'book.action.finish',
  receive: 'book.action.receive',
  send: 'book.action.send',
  reclaim: 'book.action.reclaim',
  cancel: 'book.action.cancel',
  request: 'book.action.request',
  separate: 'book.action.separate',
  edit: 'book.action.edit',
  findInfo: 'book.action.findInfo',
  archive: 'book.action.archive',
}

const DONE: Record<Exclude<UiAction, 'archive'>, MessageKey> = {
  request: 'book.done.request',
  cancel: 'book.done.cancel',
  finish: 'book.done.finish',
  receive: 'book.done.receive',
  send: 'book.done.send',
  reclaim: 'book.done.reclaim',
  separate: 'book.done.separate',
  edit: 'book.done.edit',
  findInfo: 'book.done.findInfo',
}

const isStep = (a: UiAction): a is Step =>
  a === 'cancel' || a === 'archive' || a === 'finish' || a === 'separate' || a === 'edit' || a === 'findInfo'

/** `compact`: 책장 카드처럼 좁은 곳 — 버튼 글씨를 줄이고 한 줄로. */
export function BookActions({ book, me, only, compact = false }: { book: LibraryBook; me: MemberId; only?: UiAction[]; compact?: boolean }) {
  const navigate = useNavigate()
  const [step, setStep] = useState<Step | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const [date, setDate] = useState(() => seoulToday())
  const { busy, failure, done, run, reset, announce } = useBookAction(book.id)

  const avail = availableActions(book.state, me)
  const primary = only ? avail.primary.filter((a) => only.includes(a)) : avail.primary
  const more = only ? [] : avail.more
  const { status, owner } = book.state.book
  const ownerReadsNow = owner === me && status === 'AT_HOME' && !Object.hasOwn(book.state.readers, me)
  const today = seoulToday()

  function labelOf(a: UiAction): string {
    return t(a === 'request' && ownerReadsNow ? 'book.action.startReading' : LABEL[a])
  }

  function press(a: UiAction) {
    reset()
    if (isStep(a)) {
      if (a === 'finish' || a === 'separate') setDate(seoulToday())
      setStep(a)
      return
    }
    const id = book.id
    if (a === 'request') void run(() => requestBook(id), ownerReadsNow ? 'book.done.startReading' : DONE.request)
    else if (a === 'receive') void run(() => markReceived([id]), DONE.receive)
    else if (a === 'send' && book.state.book.passTo) void run(() => markSent([id], book.state.book.passTo ?? ''), DONE.send)
    else if (a === 'reclaim') void run(() => reclaimBook(id), DONE.reclaim)
  }

  function confirm(a: Step) {
    const id = book.id
    const close = (ok: boolean) => {
      if (ok) {
        setStep(null)
        setMoreOpen(false)
      }
    }
    if (a === 'cancel') void run(() => cancelRequest(id), DONE.cancel).then(close)
    else if (a === 'archive') void run(() => archiveBook(id)).then((ok) => ok && navigate('/shelf'))
    else if (a === 'finish') void run(() => finishReading(id, date), DONE.finish).then(close)
    else if (a === 'separate') void run(() => markReadSeparately(id, date), DONE.separate).then(close)
  }

  function stepPanel(s: Step) {
    if (s === 'edit') {
      return <BookInfoForm
          book={book}
          onDone={() => { setStep(null); setMoreOpen(false); announce(DONE.edit) }}
          onCancel={() => { setStep(null); setMoreOpen(false) }}
        />
    }
    if (s === 'findInfo') {
      return <FindInfoPanel
          book={book}
          onDone={() => { setStep(null); setMoreOpen(false); announce(DONE.findInfo) }}
          onCancel={() => { setStep(null); setMoreOpen(false) }}
        />
    }
    if (s === 'cancel' || s === 'archive') {
      const ask = s === 'cancel' ? 'book.action.cancelAsk' : 'book.action.archiveAsk'
      const yes = s === 'cancel' ? 'book.action.cancelConfirm' : 'book.action.archiveConfirm'
      return (
        <div className="flex flex-col gap-2">
          <Note>{t(ask)}</Note>
          <Button onClick={() => confirm(s)} disabled={busy}>{t(yes)}</Button>
          <Button className="bg-indigo text-ink" onClick={() => setStep(null)} disabled={busy}>{t('common.cancel')}</Button>
        </div>
      )
    }
    return (
      <div className="flex flex-col gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t('book.action.date')}
          <input type="date" className={inputClass} value={date} max={today} onChange={(e) => setDate(e.target.value)} />
        </label>
        <Button onClick={() => confirm(s)} disabled={busy || date === ''}>{t('book.action.confirm')}</Button>
        <Button className="bg-indigo text-ink" onClick={() => setStep(null)} disabled={busy}>{t('common.cancel')}</Button>
      </div>
    )
  }

  const feedback = (
    <>
      {failure && <Note>{failure}</Note>}
      {done && <Note>{done}</Note>}
    </>
  )

  if (step) {
    return (
      <div className="flex flex-col gap-3">
        {stepPanel(step)}
        {feedback}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {primary.map((a) => (
        <Button key={a} className={compact ? 'w-full px-2 text-sm whitespace-nowrap' : 'w-full text-lg'} onClick={() => press(a)} disabled={busy}>
          {labelOf(a)}
        </Button>
      ))}
      {more.length > 0 && (
        <>
          <button
            type="button"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((o) => !o)}
            className="min-h-11 self-start px-1 text-ink-2 underline"
          >
            {t('book.action.more')}
          </button>
          {moreOpen &&
            more.map((a) => (
              <Button key={a} className="bg-indigo text-ink" onClick={() => press(a)} disabled={busy}>
                {labelOf(a)}
              </Button>
            ))}
        </>
      )}
      {feedback}
    </div>
  )
}
