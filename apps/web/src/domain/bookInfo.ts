// 책 정보 고치기 규칙. DB update_book_info(0014_update_book_info.sql)와 같은 표(book-info-cases.json)로 양쪽을 검사한다.
export type BookInfoInput = {
  title: string
  author: string | null
  publisher: string | null
  coverUrl: string | null
}

export type BookInfoCheck = { ok: true } | { ok: false; field: keyof BookInfoInput }

// 앞뒤에서 지우는 공백 집합은 shipping.ts·DB public._trim_ws와 같다.
const EDGE_WS = /^[ \t\n\r\v\f\u00a0\u3000]+|[ \t\n\r\v\f\u00a0\u3000]+$/g
const trimWs = (s: string): string => s.replace(EDGE_WS, '')
const trimOrNull = (s: string | null): string | null => {
  const t = trimWs(s ?? '')
  return t === '' ? null : t
}

export function normalizeBookInfo(i: BookInfoInput): BookInfoInput {
  return {
    title: trimWs(i.title),
    author: trimOrNull(i.author),
    publisher: trimOrNull(i.publisher),
    coverUrl: trimOrNull(i.coverUrl),
  }
}

const len = (s: string): number => [...s].length

/** 이미 normalizeBookInfo를 거친 값을 검사한다. */
export function validateBookInfo(i: BookInfoInput): BookInfoCheck {
  if (len(i.title) < 1 || len(i.title) > 200) return { ok: false, field: 'title' }
  if (i.author !== null && len(i.author) > 100) return { ok: false, field: 'author' }
  if (i.publisher !== null && len(i.publisher) > 100) return { ok: false, field: 'publisher' }
  if (i.coverUrl !== null && (!i.coverUrl.startsWith('https://') || len(i.coverUrl) > 500)) {
    return { ok: false, field: 'coverUrl' }
  }
  return { ok: true }
}

export type RegisterInfoInput = BookInfoInput & { isbn: string | null }

export type RegisterInfoCheck = { ok: true } | { ok: false; field: keyof RegisterInfoInput }

export function normalizeRegisterInfo(i: RegisterInfoInput): RegisterInfoInput {
  return { ...normalizeBookInfo(i), isbn: trimOrNull(i.isbn) }
}

/** 이미 normalizeRegisterInfo를 거친 값을 검사한다. DB register_book(0016)과 같은 규칙. */
export function validateRegisterInfo(i: RegisterInfoInput): RegisterInfoCheck {
  const base = validateBookInfo(i)
  if (!base.ok) return base
  if (i.isbn !== null && !/^\d{13}$/.test(i.isbn)) return { ok: false, field: 'isbn' }
  return { ok: true }
}
