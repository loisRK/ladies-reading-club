export type BookSearchRequest =
  | { mode: 'search'; query: string }
  | { mode: 'detail' | 'keywords' | 'nl'; isbn: string }

export function parseBookSearchRequest(body: unknown): BookSearchRequest | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
  const { mode, query, isbn } = body as Record<string, unknown>
  if (mode === 'search') {
    if (typeof query !== 'string') return null
    const q = query.trim()
    return q.length >= 1 && q.length <= 100 ? { mode, query: q } : null
  }
  if (mode === 'detail' || mode === 'keywords' || mode === 'nl') {
    if (typeof isbn !== 'string') return null
    const digits = isbn.replace(/-/g, '')
    return /^\d{10}$|^\d{13}$/.test(digits) ? { mode, isbn: digits } : null
  }
  return null
}
