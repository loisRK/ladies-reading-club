export type PushLocale = 'ko' | 'en'
export type PushKind = 'test'

const TEXTS: Record<PushKind, Record<PushLocale, { title: string; body: string }>> = {
  test: {
    ko: { title: '교환독서', body: '알림이 잘 와요! 📚' },
    en: { title: 'Book Relay', body: 'Notifications work! 📚' },
  },
}

export function pushText(kind: PushKind, locale: PushLocale): { title: string; body: string } {
  return TEXTS[kind][locale]
}
