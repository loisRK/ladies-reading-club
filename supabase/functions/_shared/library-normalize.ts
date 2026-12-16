export type NormalizedBook = {
  title: string
  author: string | null
  publisher: string | null
  isbn13: string | null
  coverUrl: string | null
  pubDate: string | null
  kdc: string | null
  pageCount: number | null
  description: string | null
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

function isbn13Of(v: unknown): string | null {
  const s = str(v)?.replace(/-/g, '') ?? null
  return s && /^\d{13}$/.test(s) ? s : null
}

/** "320 p.", "xii, 320 p.", "320쪽" → 320. 정수가 없으면 null. */
export function parsePageCount(v: unknown): number | null {
  const s = str(v)
  if (!s) return null
  const m = s.match(/\d+/)
  return m ? Number(m[0]) : null
}

function response(raw: unknown): Rec | null {
  return rec(rec(raw)?.response)
}

/** 정보나루 `response.error` 등 한도·키 오류 메시지. 없으면 null. */
export function detectUpstreamError(raw: unknown): string | null {
  const err = response(raw)?.error
  if (err === undefined || err === null) return null
  return str(err) ?? 'unknown'
}

function fromData4Library(b: Rec): NormalizedBook | null {
  const title = str(b.bookname)
  if (!title) return null
  return {
    title,
    author: str(b.authors),
    publisher: str(b.publisher),
    isbn13: isbn13Of(b.isbn13),
    coverUrl: str(b.bookImageURL),
    pubDate: str(b.publication_date) ?? str(b.publication_year),
    kdc: str(b.class_no),
    pageCount: null,
    description: str(b.description),
  }
}

/** 정보나루 srchBooks: `response.docs[].doc` */
export function normalizeSearch(raw: unknown): NormalizedBook[] {
  const docs = response(raw)?.docs
  if (!Array.isArray(docs)) return []
  const out: NormalizedBook[] = []
  for (const d of docs) {
    const doc = rec(rec(d)?.doc)
    const b = doc ? fromData4Library(doc) : null
    if (b) out.push(b)
  }
  return out
}

/** 정보나루 srchDtlList: `response.detail[0].book` */
export function normalizeDetail(raw: unknown): NormalizedBook | null {
  const detail = response(raw)?.detail
  if (!Array.isArray(detail)) return null
  const book = rec(rec(detail[0])?.book)
  return book ? fromData4Library(book) : null
}

/** 정보나루 keywordList: `response.items[].item` */
export function normalizeKeywords(raw: unknown): { word: string; weight: number }[] {
  const items = response(raw)?.items
  if (!Array.isArray(items)) return []
  const out: { word: string; weight: number }[] = []
  for (const i of items) {
    const item = rec(rec(i)?.item)
    const word = str(item?.word)
    const weight = Number(str(item?.weight))
    if (word && Number.isFinite(weight)) out.push({ word, weight })
  }
  return out
}

/** 국중도 ISBN 서지: `docs[0]` */
export function normalizeNl(raw: unknown): NormalizedBook | null {
  const docs = rec(raw)?.docs
  if (!Array.isArray(docs)) return null
  const d = rec(docs[0])
  if (!d) return null
  const title = str(d.TITLE)
  if (!title) return null
  return {
    title,
    author: str(d.AUTHOR),
    publisher: str(d.PUBLISHER),
    isbn13: isbn13Of(d.EA_ISBN),
    coverUrl: str(d.TITLE_URL),
    pubDate: str(d.PUBLISH_PREDATE),
    kdc: str(d.KDC),
    pageCount: parsePageCount(d.PAGE),
    description: str(d.BOOK_INTRODUCTION) ?? str(d.BOOK_SUMMARY),
  }
}
