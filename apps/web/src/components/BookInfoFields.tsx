import { type BookInfoInput } from '../domain/bookInfo'
import { t, type MessageKey } from '../i18n'
import { Note, inputClass } from './ui'

export type BookInfoValues = { title: string; author: string; publisher: string; coverUrl: string }

const FIELDS: { field: keyof BookInfoInput; label: MessageKey; error: MessageKey }[] = [
  { field: 'title', label: 'bookInfo.title', error: 'bookInfo.error.title' },
  { field: 'author', label: 'bookInfo.author', error: 'bookInfo.error.author' },
  { field: 'publisher', label: 'bookInfo.publisher', error: 'bookInfo.error.publisher' },
  { field: 'coverUrl', label: 'bookInfo.coverUrl', error: 'bookInfo.error.coverUrl' },
]

/** 책 정보 입력 칸. `fields`로 보일 칸을 고른다(기본은 4칸 모두). 값 규칙은 domain/bookInfo.ts. */
export function BookInfoFields({
  values,
  onChange,
  bad,
  fields = ['title', 'author', 'publisher', 'coverUrl'],
}: {
  values: BookInfoValues
  onChange: (next: BookInfoValues) => void
  bad: keyof BookInfoInput | null
  fields?: (keyof BookInfoInput)[]
}) {
  return (
    <>
      {FIELDS.filter(({ field }) => fields.includes(field)).map(({ field, label, error }) => (
        <div key={field} className="flex flex-col gap-1">
          <label className="flex flex-col gap-1 text-sm">
            {t(label)}
            <input
              className={inputClass}
              value={values[field]}
              onChange={(e) => onChange({ ...values, [field]: e.target.value })}
              aria-invalid={bad === field}
              {...(field === 'coverUrl' ? { inputMode: 'url' as const } : {})}
            />
          </label>
          {bad === field && <Note>{t(error)}</Note>}
        </div>
      ))}
    </>
  )
}
