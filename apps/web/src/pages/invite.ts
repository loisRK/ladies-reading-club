import { t, type Locale } from '../i18n'

/** 기획안 4.5 초대 메시지. 링크는 앱 주소(origin). */
export function inviteMessage(origin: string, locale: Locale): string {
  return t('invite.message', { origin }, locale)
}
