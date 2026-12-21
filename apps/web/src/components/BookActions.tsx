import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { availableActions, type UiAction } from '../domain/actions'
import type { LibraryBook } from '../domain/library'
import type { MemberId } from '../domain/types'
import { t, type MessageKey } from '../i18n'
import {
  archiveBook, cancelRequest, finishReading, markReadSeparately, markReceived, reclaimBook, requestBook,
} from '../lib/books'
import { seoulToday } from '../lib/date'
import { qk } from '../lib/queries'
import { RpcError } from '../lib/rpc'
import { BookInfoForm } from './BookInfoForm'
import { Button, Note, inputClass } from './ui'

/** 두 번째 단계가 필요한 버튼. 나머지는 누르면 바로 실행. */
type Step = 'cancel' | 'archive' | 'finish' | 'separate' | 'edit'

const LABEL: Record<UiAction, MessageKey> = {
  finish: 'book.action.finish',
  receive: 'book.action.receive',
  reclaim: 'book.action.reclaim',
  cancel: 'book.action.cancel',
  request: 'book.action.request',
  separate: 'book.action.separate',
  edit: 'book.action.edit',
  archive: 'book.action.archive',
}

const DONE: Record<Exclude<UiAction, 'archive'>, MessageKey> = {
  request: 'book.done.request',
  cancel: 'book.done.cancel',
  finish: 'book.done.finish',
  receive: 'book.done.receive',
  reclaim: 'book.done.reclaim',
  separate: 'book.done.separate',
  edit: 'book.done.edit',
}

const isStep = (a: UiAction): a is Step => a === 'cancel' || a === 'archive' || a === 'finish' || a === 'separate' || a === 'edit'

export function BookActions({ book, me }: { book: LibraryBook; me: MemberId }) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [step, setStep] = useState<Step | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const [date, setDate] = useState(() => seoulToday())
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  // state 만으로는 같은 틱의 두 번째 클릭을 못 막는다.
  const locked = useRef(false)

  const { primary, more } = availableActions(book.state, me)
  const { status, owner } = book.state.book
  const ownerReadsNow = owner === me && status === 'AT_HOME' && !Object.hasOwn(book.state.readers, me)
  const today = seoulToday()

  function labelOf(a: UiAction): string {
    return t(a === 'request' && ownerReadsNow ? 'book.action.startReading' : LABEL[a])
  }

  async function run(a: UiAction, call: () => Promise<void>) {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    setFailure(null)
    setDone(null)
    try {
      await call()
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.library }),
        qc.invalidateQueries({ queryKey: qk.bookEvents(book.id) }),
      ])
      setStep(null)
      setMoreOpen(false)
      if (a === 'archive') navigate('/shelf')
      else setDone(t(DONE[a]))
    } catch (e) {
      setFailure(t(e instanceof RpcError ? e.key : 'error.unknown'))
    } finally {
      locked.current = false
      setBusy(false)
    }
  }

  function press(a: UiAction) {
    setFailure(null)
    setDone(null)
    if (isStep(a)) {
      if (a === 'finish' || a === 'separate') setDate(seoulToday())
      setStep(a)
      return
    }
    const id = book.id
    if (a === 'request') void run(a, () => requestBook(id))
    else if (a === 'receive') void run(a, () => markReceived([id]))
    else if (a === 'reclaim') void run(a, () => reclaimBook(id))
  }

  function confirm(a: Step) {
    const id = book.id
    if (a === 'cancel') void run(a, () => cancelRequest(id))
    else if (a === 'archive') void run(a, () => archiveBook(id))
    else if (a === 'finish') void run(a, () => finishReading(id, date))
    else if (a === 'separate') void run(a, () => markReadSeparately(id, date))
  }

  function stepPanel(s: Step) {
    if (s === 'edit') {
      return <BookInfoForm book={book} onDone={() => { setStep(null); setMoreOpen(false); setDone(t('book.done.edit')) }} />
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
        <Button key={a} className="w-full text-lg" onClick={() => press(a)} disabled={busy}>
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
