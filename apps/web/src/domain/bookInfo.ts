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
