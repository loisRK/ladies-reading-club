import { useState } from 'react'
import { normalizeBookInfo, validateBookInfo, type BookInfoInput } from '../domain/bookInfo'
import type { LibraryBook } from '../domain/library'
import { t } from '../i18n'
import { updateBookInfo } from '../lib/books'
import { BookInfoFields } from './BookInfoFields'
import { Button, Note } from './ui'
import { useBookAction } from './useBookAction'

/** 주인이 책 제목·저자·출판사·표지 주소를 고친다. 값 규칙은 domain/bookInfo.ts (DB와 같음). */
export function BookInfoForm({ book, onDone, onCancel }: { book: LibraryBook; onDone: () => void; onCancel: () => void }) {
  const [values, setValues] = useState({
    title: book.title,
    author: book.author ?? '',
    publisher: book.publisher ?? '',
    coverUrl: book.coverUrl ?? '',
  })
  const [bad, setBad] = useState<keyof BookInfoInput | null>(null)
  const { busy, failure, run, reset } = useBookAction(book.id)

  async function onSave() {
    const input = normalizeBookInfo(values)
    const check = validateBookInfo(input)
    if (!check.ok) {
      setBad(check.field)
      reset()
      return
    }
    setBad(null)
    if (await run(() => updateBookInfo(book.id, input))) onDone()
  }

  return (
    <div className="flex flex-col gap-3">
      <BookInfoFields values={values} onChange={setValues} bad={bad} />
      {failure && <Note>{failure}</Note>}
      <Button onClick={() => void onSave()} disabled={busy}>
        {t('bookInfo.save')}
      </Button>
      <Button className="bg-indigo text-ink" onClick={onCancel} disabled={busy}>
        {t('common.cancel')}
      </Button>
    </div>
  )
}
