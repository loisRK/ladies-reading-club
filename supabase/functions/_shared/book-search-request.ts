export type BookSearchRequest =
  | { mode: 'search'; query: string }
  | { mode: 'find'; query: string }
  | { mode: 'detail' | 'keywords' | 'nl'; isbn: string }

export function parseBookSearchRequest(body: unknown): BookSearchRequest | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
  const { mode, query, isbn } = body as Record<string, unknown>
  if (mode === 'search' || mode === 'find') {
    if (typeof query !== 'string') return null
    const q = query.trim()
    return q.length >= 1 && q.length <= 100 ? { mode, query: q } : null
  }
  if (mode === 'detail' || mode === 'keywords' || mode === 'nl') {
    if (typeof isbn !== 'string') return null
    const digits = isbn.replace(/-/g, '')
    if (/^\d{13}$/.test(digits)) return { mode, isbn: digits }
    if (/^\d{9}[\dXx]$/.test(digits)) {
      // 정보나루는 isbn13만 받으므로 detail/keywords는 13자리로 변환
      return { mode, isbn: mode === 'nl' ? digits.toUpperCase() : isbn10to13(digits) }
    }
    return null
  }
  return null
}

/** ISBN-10 → ISBN-13: 978 + 앞 9자리 + 새 체크숫자 */
export function isbn10to13(isbn10: string): string {
  const core = '978' + isbn10.slice(0, 9)
  let sum = 0
  for (let i = 0; i < 12; i++) sum += Number(core[i]) * (i % 2 === 0 ? 1 : 3)
  return core + String((10 - (sum % 10)) % 10)
}
