import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { BookCover } from '../components/BookCover'
import { BookInfoFields, type BookInfoValues } from '../components/BookInfoFields'
import { Button, Note, inputClass } from '../components/ui'
import { normalizeBookInfo, validateBookInfo, type BookInfoInput, type RegisterInfoInput } from '../domain/bookInfo'
import { fromFound, fromManual, inClub, type FoundBook } from '../domain/register'
import type { RegisterMode } from '../domain/types'
import { t } from '../i18n'
import { withSubject } from '../i18n/particle'
import { registerBook } from '../lib/books'
import { qk, useBookSearch, useLibrary, useMe } from '../lib/queries'
import { RpcError } from '../lib/rpc'

type Step =
  | { kind: 'search' }
  | { kind: 'manual' }
  | { kind: 'confirm'; info: RegisterInfoInput; coverUrl: string | null }

const MODES: RegisterMode[] = ['READ_NOW', 'ALREADY_READ', 'LEND_FIRST']
const DEBOUNCE_MS = 400
const MANUAL_FIELDS: (keyof BookInfoInput)[] = ['title', 'author', 'publisher']

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={t('book.back')} className="min-h-11 self-start px-1 text-ink-2">
      ← {t('book.back')}
    </button>
  )
}

const radioClass = (on: boolean) =>
  `flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 ${on ? 'bg-indigo-2 font-bold' : 'bg-indigo'}`

function Confirm({ info, coverUrl, onBack }: { info: RegisterInfoInput; coverUrl: string | null; onBack: () => void }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const lib = useLibrary()
  const me = useMe()
  const [owner, setOwner] = useState<string | null>(null)
  const [mode, setMode] = useState<RegisterMode | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  // state 만으로는 같은 틱의 두 번째 클릭을 못 막는다.
  const locked = useRef(false)

  const members = lib.data?.activeMembers ?? []
  const ownerId = owner ?? me.data?.id ?? null
  const ownerName = members.find((m) => m.id === ownerId)?.name ?? ''
  const isMe = ownerId === me.data?.id

  async function submit() {
    if (locked.current || !ownerId || !mode) return
    locked.current = true
    setBusy(true)
    setFailure(null)
    try {
      let id: number
      try {
        id = await registerBook(info, ownerId, mode)
      } catch (e) {
        setFailure(t(e instanceof RpcError ? e.key : 'error.unknown'))
        return
      }
      // 이미 등록됐으니 새로고침 실패는 보이지 않는다. 상세가 새 책을 바로 찾도록 기다린다.
      await qc.invalidateQueries({ queryKey: qk.library }).catch(() => undefined)
      navigate('/books/' + id, { replace: true, state: { notice: 'register.done' } })
    } finally {
      locked.current = false
      setBusy(false)
    }
  }

  return (
    <main className="flex flex-col gap-4 p-4">
      <BackButton onClick={onBack} />
      <h1 className="text-2xl font-bold">{t('register.title')}</h1>
      <div className="flex gap-3">
        <div className="w-16 shrink-0">
          <BookCover title={info.title} coverUrl={coverUrl} size="card" />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="font-bold">{info.title}</span>
          {info.author && <span className="text-sm text-ink-2">{info.author}</span>}
          {info.publisher && <span className="text-sm text-ink-2">{info.publisher}</span>}
        </div>
      </div>

      <div role="radiogroup" aria-label={t('register.owner')} className="flex flex-col gap-2">
        <span className="text-sm text-ink-2">{t('register.owner')}</span>
        <div className="flex flex-wrap gap-2">
          {members.map((m) => {
            const on = m.id === ownerId
            return (
              <label key={m.id} className={radioClass(on)}>
                <input
                  type="radio"
                  name="owner"
                  checked={on}
                  onChange={() => setOwner(m.id)}
                  aria-label={m.id === me.data?.id ? t('register.ownerMe') : m.name}
                />
                {m.id === me.data?.id ? t('register.ownerMe') : m.name}
              </label>
            )
          })}
        </div>
      </div>

      <div role="radiogroup" aria-label={t('register.modeLabel')} className="flex flex-col gap-2">
        <span className="text-sm text-ink-2">{t('register.modeLabel')}</span>
        {MODES.map((m) => {
          const label = isMe
            ? t(`register.mode.${m}.self`)
            : t(`register.mode.${m}.other`, { name: ownerName, nameSubj: withSubject(ownerName) })
          return (
            <label key={m} className={radioClass(mode === m)}>
              <input type="radio" name="mode" checked={mode === m} onChange={() => setMode(m)} aria-label={label} />
              {label}
            </label>
          )
        })}
      </div>

      {failure && <Note>{failure}</Note>}
      <Button onClick={() => void submit()} disabled={!mode || !ownerId || busy}>
        {t('register.submit')}
      </Button>
    </main>
  )
}

/** 책 등록: 검색 → (직접 입력) → 확인. 확인 단계는 Confirm. */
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
    return <Confirm info={step.info} coverUrl={step.coverUrl} onBack={toSearch} />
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
    setManual((m) => ({ ...m, title: m.title === '' ? query.trim() : m.title }))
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
