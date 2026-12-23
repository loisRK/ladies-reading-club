import { isbn10to13 } from './book-search-request.ts'

export type FoundBook = {
  isbn13: string | null
  title: string
  author: string | null
  publisher: string | null
  coverUrl: string | null
  pubYear: string | null
}

type Rec = Record<string, unknown>

function rec(v: unknown): Rec | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Rec) : null
}

function str(v: unknown): string | null {
  if (typeof v === 'number') return String(v)
  if (typeof v !== 'string') return null
  const t = v.trim()
  return t === '' ? null : t
}

/** 코드 포인트 기준으로 자름 */
function cut(s: string, max: number): string {
  const cps = Array.from(s)
  return cps.length <= max ? s : cps.slice(0, max).join('')
}

/** "주와 연 :청예 장편소설"·"고래:천명관 장편소설" → 첫 ':' 앞까지 (앞이 비면 전체 유지), 200자 */
export function cleanTitle(s: string): string {
  const i = s.indexOf(':')
  const head = i >= 0 ? s.slice(0, i).trim() : ''
  return cut(head !== '' ? head : s.trim(), 200)
}

const ROLE_SUFFIX = /\s+(지음|옮김|글|그림)$/
const ROLE_PREFIX = /^[^:]{1,20}?\s*:\s*/
const ROLE_PAREN = /\s*\([^)]*\)\s*$/

export function cleanAuthor(s: string | null): string | null {
  if (!s) return null
  const parts = s
    .split(';')
    .map((p) => p.trim().replace(ROLE_PREFIX, '').replace(ROLE_PAREN, '').replace(ROLE_SUFFIX, '').trim())
    .filter((p) => p !== '')
  if (parts.length === 0) return null
  return cut(parts.join(', '), 100)
}

export function httpsCover(s: string | null): string | null {
  const t = s?.trim()
  if (!t) return null
  const u = t.startsWith('http://') ? 'https://' + t.slice(7) : t
  if (!u.startsWith('https://')) return null
  return Array.from(u).length > 500 ? null : u
}

function publisherOf(v: unknown): string | null {
  const p = str(v)
  return p ? cut(p, 100) : null
}

function d4lBook(d: Rec): FoundBook | null {
  const title = cleanTitle(str(d.bookname) ?? '')
  if (title === '') return null
  const isbn = str(d.isbn13)?.replace(/-/g, '') ?? null
  return {
    isbn13: isbn && /^\d{13}$/.test(isbn) ? isbn : null,
    title,
    author: cleanAuthor(str(d.authors)),
    publisher: publisherOf(d.publisher),
    coverUrl: httpsCover(str(d.bookImageURL)),
    pubYear: str(d.publication_year),
  }
}

export function foundFromD4l(raw: unknown): FoundBook[] {
  const docs = rec(rec(raw)?.response)?.docs
  if (!Array.isArray(docs)) return []
  const out: FoundBook[] = []
  for (const e of docs) {
    const b = d4lBook(rec(rec(e)?.doc) ?? {})
    if (b) out.push(b)
  }
  return out
}

function nlBook(d: Rec): FoundBook | null {
  if (str(d.EBOOK_YN) === 'Y') return null
  const raw = str(d.EA_ISBN)?.replace(/-/g, '') ?? ''
  if (!/^(\d{10}|\d{13})$/.test(raw)) return null
  const title = cleanTitle(str(d.TITLE) ?? '')
  if (title === '') return null
  const year = str(d.PUBLISH_PREDATE)?.slice(0, 4) ?? null
  return {
    isbn13: raw.length === 10 ? isbn10to13(raw) : raw,
    title,
    author: cleanAuthor(str(d.AUTHOR)),
    publisher: publisherOf(d.PUBLISHER),
    coverUrl: httpsCover(str(d.TITLE_URL)),
    pubYear: year && /^\d{4}$/.test(year) ? year : null,
  }
}

export function foundFromNl(raw: unknown): FoundBook[] {
  const docs = rec(raw)?.docs
  if (!Array.isArray(docs)) return []
  const out: FoundBook[] = []
  for (const e of docs) {
    const b = nlBook(rec(e) ?? {})
    if (b) out.push(b)
  }
  return out
}

/** 같은 ISBN은 첫 항목에 모으고 빈 칸만 채움. ISBN 없는 항목은 그대로 둠. */
export function mergeFound(lists: FoundBook[][], limit = 30): FoundBook[] {
  const out: FoundBook[] = []
  const byIsbn = new Map<string, FoundBook>()
  for (const list of lists) {
    for (const b of list) {
      const prev = b.isbn13 ? byIsbn.get(b.isbn13) : undefined
      if (prev) {
        prev.author ??= b.author
        prev.publisher ??= b.publisher
        prev.coverUrl ??= b.coverUrl
        prev.pubYear ??= b.pubYear
        continue
      }
      const copy = { ...b }
      if (copy.isbn13) byIsbn.set(copy.isbn13, copy)
      out.push(copy)
    }
  }
  return out.slice(0, limit)
}

export type FindParams = { title?: string; author?: string }
export type FindLabel = 'title' | 'author' | 'split1' | 'split2'
export type FindFetch = (source: 'd4l' | 'nl', params: FindParams, label: FindLabel) => Promise<unknown | null>
type Step = { source: 'd4l' | 'nl'; label: FindLabel; params: FindParams }

/**
 * 검색 계획. 기본 4번(정보나루·국중도 × 제목·저자).
 * 두 단어 이상이면 "고래 천명관"처럼 제목·저자를 섞어 친 경우를 위해 나눠 찾기 4번을 앞에 더한다:
 * split1 = 앞부분 제목 + 끝 단어 저자, split2 = 첫 단어 저자 + 나머지 제목.
 */
export function findPlan(query: string): Step[] {
  const q = query.trim().replace(/\s+/g, ' ')
  const words = q.split(' ')
  const both = (label: FindLabel, params: FindParams): Step[] => [
    { source: 'd4l', label, params },
    { source: 'nl', label, params },
  ]
  const base = [...both('title', { title: q }), ...both('author', { author: q })]
  if (words.length < 2) return base
  return [
    ...both('split1', { title: words.slice(0, -1).join(' '), author: words[words.length - 1] }),
    ...both('split2', { author: words[0], title: words.slice(1).join(' ') }),
    ...base,
  ]
}

/** 계획대로 함께 검색해 합친다. 모두 실패하면 null. */
export async function findBooks(query: string, fetchJson: FindFetch): Promise<FoundBook[] | null> {
  const plan = findPlan(query)
  const raws = await Promise.all(plan.map((p) => fetchJson(p.source, p.params, p.label)))
  if (raws.every((r) => r === null)) return null
  const lists = raws.map((raw, i) =>
    raw === null ? [] : plan[i].source === 'd4l' ? foundFromD4l(raw) : foundFromNl(raw)
  )
  return mergeFound(lists)
}
