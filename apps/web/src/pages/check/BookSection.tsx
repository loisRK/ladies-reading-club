import { useState } from 'react'
import { Button, Note, Section, inputClass } from '../../components/ui'
import { t, type MessageKey } from '../../i18n'
import { callFunction, type FnResult } from '../../lib/functions'

type NormalizedBook = {
  title: string
  author: string | null
  publisher: string | null
  isbn13: string | null
  coverUrl: string | null
}
type SearchData = { normalized: NormalizedBook[]; raw: unknown }
type LookupMode = 'detail' | 'keywords' | 'nl'
type Lookup = { mode: LookupMode; text: string }

const LOOKUP_LABEL: Record<LookupMode, MessageKey> = {
  detail: 'check.book.detail',
  keywords: 'check.book.keywords',
  nl: 'check.book.nl',
}

/** 실패 응답 → 안내 문구 키. 401 로그인, 500 키 없음, 502 정보나루·국중도 문제. */
function failureKey(res: Extract<FnResult<unknown>, { ok: false }>): MessageKey {
  if (res.status === 401) return 'check.auth.needsLogin'
  if (res.status === 500 && res.code === 'server_misconfigured') return 'check.book.notReady'
  if (res.status === 502) return 'check.book.unavailable'
  return 'check.common.failed'
}

function Raw({ label, text }: { label: string; text: string }) {
  return (
    <details className="text-xs">
      <summary className="min-h-11 cursor-pointer py-3 text-link">{label}</summary>
      <pre className="overflow-x-auto whitespace-pre-wrap break-all font-num text-ink-2">{text}</pre>
    </details>
  )
}

type Props = {
  loggedIn: boolean
  disabled: boolean
  onSearched: (s: { query: string; count: number; error?: string }) => void
}

export function BookSection({ loggedIn, disabled, onSearched }: Props) {
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [result, setResult] = useState<SearchData | null>(null)
  const [lookups, setLookups] = useState<Record<string, Lookup[]>>({})
  const off = disabled || !loggedIn || busy

  async function onSearch() {
    const q = query.trim()
    setBusy(true)
    setNote(null)
    setResult(null)
    setLookups({})
    const res = await callFunction<SearchData>('book-search', { mode: 'search', query: q })
    setBusy(false)
    if (!res.ok) {
      setNote(t(failureKey(res)))
      onSearched({ query: q, count: 0, error: `${res.status} ${res.code}` })
      return
    }
    const count = res.data.normalized.length
    setResult(res.data)
    setNote(t(count === 0 ? 'check.book.empty' : 'check.book.count', { n: count }))
    onSearched({ query: q, count })
  }

  // 결과 줄 탭: 상세 → 키워드 → 국중도를 차례로 부르고, 각 결과를 접어서 보여 준다
  async function onRow(isbn: string) {
    setLookups((prev) => ({ ...prev, [isbn]: [] }))
    for (const mode of ['detail', 'keywords', 'nl'] as const) {
      const res = await callFunction<unknown>('book-search', { mode, isbn })
      const text = res.ok ? JSON.stringify(res.data, null, 2) : `${res.status} ${res.code} · ${t(failureKey(res))}`
      const item: Lookup = { mode, text }
      setLookups((prev) => ({ ...prev, [isbn]: [...(prev[isbn] ?? []), item] }))
    }
  }

  return (
    <Section title={t('check.book.title')}>
      {!loggedIn && <Note>{t('check.auth.needsLogin')}</Note>}
      <label className="flex flex-col gap-1 text-sm">
        {t('check.book.queryLabel')}
        <input className={inputClass} value={query} onChange={(e) => setQuery(e.target.value)} disabled={disabled} />
      </label>
      <Button onClick={() => void onSearch()} disabled={off || query.trim() === ''}>
        {t('check.book.search')}
      </Button>
      {note && <Note>{note}</Note>}
      {result && result.normalized.length > 0 && (
        <>
          <p className="text-xs text-ink-3">{t('check.book.tapHint')}</p>
          <ul className="flex flex-col gap-2">
            {result.normalized.map((book, i) => (
              <li key={book.isbn13 ?? i} className="rounded-sm border border-line p-2">
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center gap-3 text-left disabled:opacity-40"
                  disabled={!book.isbn13}
                  onClick={() => book.isbn13 && void onRow(book.isbn13)}
                >
                  {book.coverUrl && <img src={book.coverUrl} alt="" className="h-16 w-11 rounded-xs object-cover" />}
                  <span className="text-sm">
                    {book.title} · {book.author ?? '-'} · {book.publisher ?? '-'} ·{' '}
                    <span className="font-num">{book.isbn13 ?? t('check.book.noIsbn')}</span>
                  </span>
                </button>
                {book.isbn13 &&
                  lookups[book.isbn13]?.map((l) => <Raw key={l.mode} label={t(LOOKUP_LABEL[l.mode])} text={l.text} />)}
              </li>
            ))}
          </ul>
        </>
      )}
      {result && <Raw label={t('check.book.raw')} text={JSON.stringify(result.raw, null, 2)} />}
    </Section>
  )
}
