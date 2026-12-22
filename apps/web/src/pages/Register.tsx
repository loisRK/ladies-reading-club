import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { BookCover } from '../components/BookCover'
import { BookInfoFields, type BookInfoValues } from '../components/BookInfoFields'
import { Button, Note, inputClass } from '../components/ui'
import { normalizeBookInfo, validateBookInfo, type BookInfoInput, type RegisterInfoInput } from '../domain/bookInfo'
import { fromFound, fromManual, inClub, type FoundBook } from '../domain/register'
import { t } from '../i18n'
import { useBookSearch, useLibrary } from '../lib/queries'

type Step =
  | { kind: 'search' }
  | { kind: 'manual' }
  | { kind: 'confirm'; info: RegisterInfoInput; coverUrl: string | null }

const DEBOUNCE_MS = 400
const MANUAL_FIELDS: (keyof BookInfoInput)[] = ['title', 'author', 'publisher']

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={t('book.back')} className="min-h-11 self-start px-1 text-ink-2">
      ← {t('book.back')}
    </button>
  )
}

/** 책 등록: 검색 → (직접 입력) → 확인. 확인 단계는 Task 6이 채운다. */
export function Register() {
  const navigate = useNavigate()
  const location = useLocation()
  const [step, setStep] = useState<Step>({ kind: 'search' })
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [manual, setManual] = useState<BookInfoValues>({ title: '', author: '', publisher: '', coverUrl: '' })
  const [bad, setBad] = useState<keyof BookInfoInput | null>(null)
  const lib = useLibrary()
  const search = useBookSearch(debounced)

  useEffect(() => {
    const id = setTimeout(() => setDebounced(query.trim()), DEBOUNCE_MS)
    return () => clearTimeout(id)
  }, [query])

  const leave = () => (location.key === 'default' ? navigate('/shelf') : navigate(-1))
  const toSearch = () => setStep({ kind: 'search' })

  if (step.kind === 'confirm') {
    return (
      <main className="flex flex-col gap-4 p-4">
        <BackButton onClick={toSearch} />
        <h1 className="text-2xl font-bold">{t('register.title')}</h1>
        <div className="flex gap-3">
          <div className="w-16 shrink-0">
            <BookCover title={step.info.title} coverUrl={step.coverUrl} size="card" />
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="font-bold">{step.info.title}</span>
            {step.info.author && <span className="text-sm text-ink-2">{step.info.author}</span>}
            {step.info.publisher && <span className="text-sm text-ink-2">{step.info.publisher}</span>}
          </div>
        </div>
      </main>
    )
  }

  if (step.kind === 'manual') {
    const onNext = () => {
      const info = fromManual(manual)
      const normalized = normalizeBookInfo({ ...info, coverUrl: null })
      const check = validateBookInfo(normalized)
      if (!check.ok) {
        setBad(check.field)
        return
      }
      setBad(null)
      setStep({ kind: 'confirm', info: { ...info, ...normalized }, coverUrl: null })
    }
    return (
      <main className="flex flex-col gap-4 p-4">
        <BackButton onClick={toSearch} />
        <h1 className="text-2xl font-bold">{t('register.manualTitle')}</h1>
        <BookInfoFields values={manual} onChange={setManual} bad={bad} fields={MANUAL_FIELDS} />
        <Button onClick={onNext}>{t('common.next')}</Button>
      </main>
    )
  }

  const results: FoundBook[] | undefined = search.data
  const books = lib.data?.books ?? []
  const pick = (f: FoundBook) => setStep({ kind: 'confirm', info: fromFound(f), coverUrl: f.coverUrl })
  const goManual = () => {
    setManual((m) => ({ ...m, title: query.trim() }))
    setBad(null)
    setStep({ kind: 'manual' })
  }

  return (
    <main className="flex flex-col gap-4 p-4">
      <BackButton onClick={leave} />
      <h1 className="text-2xl font-bold">{t('register.title')}</h1>
      <input
        type="search"
        autoFocus
        maxLength={100}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t('register.hint')}
        aria-label={t('register.searchLabel')}
        className={inputClass}
      />
      {debounced !== '' && search.isPending && <Note>{t('register.searching')}</Note>}
      {debounced !== '' && search.isError && <Note>{t('register.searchFailed')}</Note>}
      {results && results.length === 0 && <Note>{t('register.noResults')}</Note>}
      {results && results.length > 0 && (
        <ul className="flex flex-col gap-2">
          {results.map((f, i) => (
            <li key={`${f.isbn13 ?? 'x'}-${i}`}>
              <button
                type="button"
                onClick={() => pick(f)}
                className="flex min-h-11 w-full gap-3 rounded-lg bg-indigo p-2 text-left"
              >
                <span className="w-14 shrink-0">
                  <BookCover title={f.title} coverUrl={f.coverUrl} size="card" />
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="line-clamp-2 font-bold">{f.title}</span>
                  {f.author && <span className="text-sm text-ink-2">{f.author}</span>}
                  {(f.publisher || f.pubYear) && (
                    <span className="text-xs text-ink-3">{[f.publisher, f.pubYear].filter(Boolean).join(' · ')}</span>
                  )}
                  {inClub(books, f.isbn13) && <span className="text-xs text-ink-2">{t('register.inClub')}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={goManual} className="min-h-11 self-start px-1 text-sm text-ink-2 underline">
        {t('register.manualLink')}
      </button>
    </main>
  )
}
