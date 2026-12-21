import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { normalizeBookInfo, validateBookInfo, type BookInfoInput } from '../domain/bookInfo'
import type { LibraryBook } from '../domain/library'
import { t, type MessageKey } from '../i18n'
import { updateBookInfo } from '../lib/books'
import { qk } from '../lib/queries'
import { RpcError } from '../lib/rpc'
import { Button, Note, inputClass } from './ui'

const FIELDS: { field: keyof BookInfoInput; label: MessageKey; error: MessageKey }[] = [
  { field: 'title', label: 'bookInfo.title', error: 'bookInfo.error.title' },
  { field: 'author', label: 'bookInfo.author', error: 'bookInfo.error.author' },
  { field: 'publisher', label: 'bookInfo.publisher', error: 'bookInfo.error.publisher' },
  { field: 'coverUrl', label: 'bookInfo.coverUrl', error: 'bookInfo.error.coverUrl' },
]

/** 주인이 책 제목·저자·출판사·표지 주소를 고친다. 값 규칙은 domain/bookInfo.ts (DB와 같음). */
export function BookInfoForm({ book, onDone }: { book: LibraryBook; onDone: () => void }) {
  const qc = useQueryClient()
  const [values, setValues] = useState({
    title: book.title,
    author: book.author ?? '',
    publisher: book.publisher ?? '',
    coverUrl: book.coverUrl ?? '',
  })
  const [bad, setBad] = useState<keyof BookInfoInput | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const locked = useRef(false)

  async function onSave() {
    if (locked.current) return
    const input = normalizeBookInfo(values)
    const check = validateBookInfo(input)
    if (!check.ok) {
      setBad(check.field)
      setFailure(null)
      return
    }
    locked.current = true
    setBad(null)
    setBusy(true)
    setFailure(null)
    try {
      await updateBookInfo(book.id, input)
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.library }),
        qc.invalidateQueries({ queryKey: qk.bookEvents(book.id) }),
      ])
      onDone()
    } catch (e) {
      setFailure(t(e instanceof RpcError ? e.key : 'error.unknown'))
    } finally {
      locked.current = false
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {FIELDS.map(({ field, label, error }) => (
        <div key={field} className="flex flex-col gap-1">
          <label className="flex flex-col gap-1 text-sm">
            {t(label)}
            <input
              className={inputClass}
              value={values[field]}
              onChange={(e) => setValues((v) => ({ ...v, [field]: e.target.value }))}
              aria-invalid={bad === field}
              {...(field === 'coverUrl' ? { inputMode: 'url' as const } : {})}
            />
          </label>
          {bad === field && <Note>{t(error)}</Note>}
        </div>
      ))}
      {failure && <Note>{failure}</Note>}
      <Button onClick={() => void onSave()} disabled={busy}>
        {t('bookInfo.save')}
      </Button>
      <Button className="bg-indigo text-ink" onClick={onDone} disabled={busy}>
        {t('common.cancel')}
      </Button>
    </div>
  )
}
