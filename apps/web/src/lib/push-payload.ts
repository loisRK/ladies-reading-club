import { currentLocale, t, type Locale } from '../i18n'

export type PushPayload = { title: string; body: string; url: string; badge?: number }

export const FALLBACK_URL = '/check?from=push'

/** 같은 사이트 안의 경로만 허용: 한 개의 `/`로 시작, `//`·`/\` 불가 */
function safeUrl(value: unknown): string {
  if (typeof value !== 'string') return FALLBACK_URL
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return FALLBACK_URL
  return value
}

export function parsePushPayload(data: unknown, locale: Locale = currentLocale()): PushPayload {
  const fallbackTitle = t('push.fallback.title', undefined, locale)
  if (typeof data !== 'object' || data === null) {
    return { title: fallbackTitle, body: '', url: FALLBACK_URL }
  }
  const d = data as Record<string, unknown>
  const payload: PushPayload = {
    title: typeof d.title === 'string' && d.title !== '' ? d.title : fallbackTitle,
    body: typeof d.body === 'string' ? d.body : '',
    url: safeUrl(d.url),
  }
  if (typeof d.badge === 'number' && Number.isInteger(d.badge) && d.badge >= 0) {
    payload.badge = d.badge
  }
  return payload
}
