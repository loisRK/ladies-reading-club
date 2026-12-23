import { useState } from 'react'
import { useNavigate } from 'react-router'
import { normalizeBookInfo, validateBookInfo, type BookInfoInput } from '../domain/bookInfo'
import type { LibraryBook } from '../domain/library'
import { t } from '../i18n'
import { archiveBook, setBookHolder, updateBookInfo } from '../lib/books'
import { useLibrary, useMe } from '../lib/queries'
import { BookInfoFields } from './BookInfoFields'
import { HolderPicker, type HolderValue } from './HolderPicker'
import { Button, Note } from './ui'
import { useBookAction } from './useBookAction'

/**
 * 주인이 책 제목·저자·출판사·표지 주소, 지금 가진 사람을 고치고, 책을 삭제(숨기기)한다.
 * 값 규칙은 domain/bookInfo.ts, 가진 사람·삭제 규칙은 domain/transition.ts (DB와 같음). 배송 중이면 가진 사람·삭제는 없음.
 */
export function BookInfoForm({ book, onDone, onCancel }: { book: LibraryBook; onDone: () => void; onCancel: () => void }) {
  const navigate = useNavigate()
  const lib = useLibrary()
  const me = useMe()
  const [values, setValues] = useState({
    title: book.title,
    author: book.author ?? '',
    publisher: book.publisher ?? '',
    coverUrl: book.coverUrl ?? '',
  })
  const [bad, setBad] = useState<keyof BookInfoInput | null>(null)
  const { busy, failure, run, reset } = useBookAction(book.id)

  const state = book.state
  const { status, holder: curHolder, passTo } = state.book
  const readers = state.readers
  const hasRead = (m: string) => Object.hasOwn(readers, m)
  const movable = status !== 'IN_TRANSIT' && status !== 'RETURNING' && status !== 'ARCHIVED'
  const [holder, setHolder] = useState<HolderValue>({ holder: curHolder, done: hasRead(curHolder) })
  const [askDelete, setAskDelete] = useState(false)

  // 받을 차례인 사람은 고를 수 없다 (DB도 거부)
  const members = (lib.data?.activeMembers ?? []).filter((m) => m.id !== passTo)
  const holderChanged = holder.holder !== curHolder || (!hasRead(holder.holder) && holder.done !== hasRead(curHolder))

  async function onSave() {
    const input = normalizeBookInfo(values)
    const check = validateBookInfo(input)
    if (!check.ok) {
      setBad(check.field)
      reset()
      return
    }
    setBad(null)
    const infoChanged =
      input.title !== book.title ||
      input.author !== book.author ||
      input.publisher !== book.publisher ||
      input.coverUrl !== book.coverUrl
    if (infoChanged && !(await run(() => updateBookInfo(book.id, input)))) return
    if (movable && holderChanged && !(await run(() => setBookHolder(book.id, holder.holder, holder.done)))) return
    onDone()
  }

  async function onDelete() {
    if (await run(() => archiveBook(book.id))) navigate('/shelf')
  }

  if (askDelete) {
    return (
      <div className="flex flex-col gap-2">
        <Note>{t('book.deleteAsk')}</Note>
        {failure && <Note>{failure}</Note>}
        <Button className="bg-magenta text-ink" onClick={() => void onDelete()} disabled={busy}>
          {t('book.deleteConfirm')}
        </Button>
        <Button className="bg-indigo text-ink" onClick={() => setAskDelete(false)} disabled={busy}>
          {t('common.cancel')}
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <BookInfoFields values={values} onChange={setValues} bad={bad} />
      {movable && members.length > 0 && (
        <HolderPicker
          members={members}
          meId={me.data?.id ?? null}
          value={holder}
          onChange={setHolder}
          askDone={!hasRead(holder.holder)}
        />
      )}
      {failure && <Note>{failure}</Note>}
      <Button onClick={() => void onSave()} disabled={busy}>
        {t('bookInfo.save')}
      </Button>
      <Button className="bg-indigo text-ink" onClick={onCancel} disabled={busy}>
        {t('common.cancel')}
      </Button>
      {movable && (
        <button
          type="button"
          onClick={() => {
            reset()
            setAskDelete(true)
          }}
          disabled={busy}
          className="mt-2 min-h-11 self-center px-3 text-sm font-semibold text-magenta"
        >
          {t('book.delete')}
        </button>
      )}
    </div>
  )
}
