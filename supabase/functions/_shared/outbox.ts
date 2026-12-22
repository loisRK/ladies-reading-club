export type BookPushKind =
  | 'book_coming'
  | 'book_requested'
  | 'book_received'
  | 'book_receiver_changed'
  | 'book_request_canceled'
  | 'book_reclaim'
  | 'book_registered'
export type OutboxKind = 'member_waiting' | 'member_approved' | BookPushKind

// 상수 시간 비교. 길이가 다르거나 비어 있으면 false.
export function secretMatches(header: string | null, expected: string): boolean {
  if (header === null || expected === '') return false
  const a = new TextEncoder().encode(header)
  const b = new TextEncoder().encode(expected)
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

export function outboxUrl(kind: OutboxKind, params: Record<string, string> = {}): string {
  if (kind === 'member_waiting') return '/admin'
  if ((kind === 'book_received' || kind === 'book_registered') && /^\d+$/.test(params.book_id ?? '')) {
    return `/books/${params.book_id}`
  }
  return '/'
}

export function outboxResult(
  counts: { ok: number; gone: number; failed: number; subs: number },
): { status: 'sent' | 'skipped' | 'failed'; error: string | null } {
  if (counts.subs === 0) return { status: 'skipped', error: null }
  if (counts.ok >= 1) return { status: 'sent', error: null }
  return { status: 'failed', error: 'all_failed' }
}
