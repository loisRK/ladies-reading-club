import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { BookCover } from '../components/BookCover'
import { FoundRow } from '../components/FoundRow'
import { HolderPicker, type HolderValue } from '../components/HolderPicker'
import { BookInfoFields, type BookInfoValues } from '../components/BookInfoFields'
import { BackIconButton as BackButton } from '../components/BackIconButton'
import { SearchField } from '../components/SearchField'
import { Note } from '../components/ui'
import { normalizeBookInfo, validateBookInfo, type BookInfoInput, type RegisterInfoInput } from '../domain/bookInfo'
import { fromFound, fromManual, type FoundBook } from '../domain/register'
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

// 시안 v1.1 칩: 고른 것은 흰색
const chipClass = (on: boolean) =>
  `flex min-h-11 cursor-pointer items-center rounded-pill px-4 text-sm font-bold ${on ? 'bg-ink text-ink-dark' : 'bg-indigo text-ink-2'}`
const optionClass = (on: boolean) =>
  `flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-4 py-3 font-semibold ${on ? 'bg-primary text-on-primary' : 'bg-indigo'}`
const greenButton = 'min-h-12 w-full rounded-pill bg-green text-base font-extrabold text-ink-dark disabled:opacity-40'
const nextButton = 'min-h-12 w-full rounded-pill bg-primary text-base font-bold text-on-primary disabled:opacity-40'

function Confirm({ info, coverUrl, onBack }: { info: RegisterInfoInput; coverUrl: string | null; onBack: () => void }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const lib = useLibrary()
  const me = useMe()
  const [owner, setOwner] = useState<string | null>(null)
  const [mode, setMode] = useState<RegisterMode | null>(null)
  // 지금 가진 사람: null 이면 주인 (주인을 바꾸면 따라감)
  const [holder, setHolder] = useState<HolderValue | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  // state 만으로는 같은 틱의 두 번째 클릭을 못 막는다.
  const locked = useRef(false)

  const members = lib.data?.activeMembers ?? []
  const ownerId = owner ?? me.data?.id ?? null
  const ownerName = members.find((m) => m.id === ownerId)?.name ?? ''
  const isMe = ownerId === me.data?.id
  const holderValue: HolderValue = holder ?? { holder: ownerId ?? '', done: true }
  const showHolder = mode !== null && mode !== 'READ_NOW'
  const holderOther = showHolder && ownerId !== null && holderValue.holder !== ownerId ? holderValue : null

  async function submit() {
    if (locked.current || !ownerId || !mode) return
    locked.current = true
    setBusy(true)
    setFailure(null)
    try {
      let id: number
      try {
        id = holderOther ? await registerBook(info, ownerId, mode, holderOther) : await registerBook(info, ownerId, mode)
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
      <div className="flex items-center gap-3 rounded-lg bg-indigo p-3">
        <div className="w-16 shrink-0">
          <BookCover title={info.title} coverUrl={coverUrl} size="card" />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-lg leading-tight font-extrabold">{info.title}</span>
          {(info.author || info.publisher) && (
            <span className="text-sm text-ink-2">{[info.author, info.publisher].filter(Boolean).join(' · ')}</span>
          )}
        </div>
      </div>

      <div role="radiogroup" aria-label={t('register.owner')} className="flex flex-col gap-2">
        <span className="text-sm text-ink-2">{t('register.owner')}</span>
        <div className="flex flex-wrap gap-2">
          {members.map((m) => {
            const on = m.id === ownerId
            return (
              <label key={m.id} className={chipClass(on)}>
                <input
                  className="sr-only"
                  type="radio"
                  name="owner"
                  checked={on}
                  onChange={() => {
                    setOwner(m.id)
                    setHolder(null)
                  }}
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
            <label key={m} className={optionClass(mode === m)}>
              <input className="sr-only" type="radio" name="mode" checked={mode === m} onChange={() => setMode(m)} aria-label={label} />
              <span aria-hidden="true" className={`grid size-5 shrink-0 place-items-center rounded-full border-2 ${mode === m ? 'border-on-primary' : 'border-ink-3'}`}>
                {mode === m && <span className="size-2.5 rounded-full bg-on-primary" />}
              </span>
              {label}
            </label>
          )
        })}
      </div>

      {showHolder && (
        <HolderPicker
          members={members}
          meId={me.data?.id ?? null}
          value={holderValue}
          onChange={setHolder}
          askDone={holderOther !== null}
        />
      )}

      {failure && <Note>{failure}</Note>}
      <button type="button" className={`mt-2 ${greenButton}`} onClick={() => void submit()} disabled={!mode || !ownerId || busy}>
        {t('register.submit')}
      </button>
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
        <button type="button" className={nextButton} onClick={onNext}>
          {t('common.next')}
        </button>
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
      <div>
        <h1 className="text-[32px] leading-tight font-black tracking-tight">{t('register.title')}</h1>
        <p className="mt-1 text-sm text-ink-2">{t('register.lead')}</p>
      </div>
      <SearchField value={query} onChange={setQuery} autoFocus maxLength={100} placeholder={t('register.hint')} label={t('register.searchLabel')} />
      {debounced !== '' && search.isPending && <Note>{t('register.searching')}</Note>}
      {debounced !== '' && search.isError && <Note>{t('register.searchFailed')}</Note>}
      {results && results.length === 0 && <p className="py-8 text-center text-sm text-ink-2">{t('register.noResults')}</p>}
      {results && results.length > 0 && (
        <ul className="flex flex-col gap-2">
          {results.map((f, i) => (
            <li key={`${f.isbn13 ?? 'x'}-${i}`}>
              <FoundRow f={f} books={books} onPick={() => pick(f)} />
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={goManual} className="min-h-11 self-center px-4 text-sm font-semibold text-link">
        {t('register.manualLink')}
      </button>
    </main>
  )
}
