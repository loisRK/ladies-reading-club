import type { Env, Screen } from '../onboarding/env'

export type CheckState = {
  env: Env
  screen: { screen: Screen; oldIos: boolean }
  userAgent: string
  permission: NotificationPermission | 'unsupported'
  loggedIn: boolean
  lastPush?: { sent: number; removed: number; failed: number }
  lastSearch?: { query: string; count: number; error?: string }
}

const yn = (v: boolean) => (v ? 'yes' : 'no')

/**
 * [점검 결과 복사]용 텍스트. 기술 값만 넣는다.
 * 이메일·사용자 id·표시 이름은 넣지 않는다 (CheckState 에 없는 값은 읽지 않음).
 */
export function formatCheckReport(s: CheckState): string {
  const ios = s.env.iosVersion ? `iOS ${s.env.iosVersion.major}.${s.env.iosVersion.minor}` : '-'
  const push = s.lastPush
    ? `sent ${s.lastPush.sent} / removed ${s.lastPush.removed} / failed ${s.lastPush.failed}`
    : '-'
  const search = s.lastSearch
    ? `"${s.lastSearch.query}" count ${s.lastSearch.count}` +
      (s.lastSearch.error ? ` error ${s.lastSearch.error}` : '')
    : '-'
  return [
    `screen: ${s.screen.screen}`,
    `oldIos: ${yn(s.screen.oldIos)}`,
    `platform: ${s.env.platform}`,
    `iosVersion: ${ios}`,
    `browser: ${s.env.browser}`,
    `inApp: ${s.env.inApp ?? '-'}`,
    `standalone: ${yn(s.env.standalone)}`,
    `pushCapable: ${yn(s.env.pushCapable)}`,
    `permission: ${s.permission}`,
    `loggedIn: ${yn(s.loggedIn)}`,
    `lastPush: ${push}`,
    `lastSearch: ${search}`,
    `ua: ${s.userAgent}`,
  ].join('\n')
}

/** 화면 표시용: bori@example.com → b***@example.com */
export function maskEmail(email: string): string {
  const at = email.indexOf('@')
  if (at < 1) return '***'
  return `${email[0]}***${email.slice(at)}`
}
