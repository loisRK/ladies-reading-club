export type PushLocale = 'ko' | 'en'
export type PushKind = 'test' | 'member_waiting' | 'member_approved'

type Text = { title: string; body: string }

const TEXTS: Record<PushKind, Record<PushLocale, Text>> = {
  test: {
    ko: { title: '교환독서', body: '알림이 잘 와요! 📚' },
    en: { title: 'Book Relay', body: 'Notifications work! 📚' },
  },
  member_waiting: {
    ko: { title: '교환독서', body: '🙋 {name}님이 승인을 기다려요' },
    en: { title: 'Book Relay', body: '🙋 {name} is waiting to join' },
  },
  member_approved: {
    ko: { title: '교환독서', body: '승인됐어요! 지금 바로 둘러보세요 📚' },
    en: { title: 'Book Relay', body: "You're in! Take a look around 📚" },
  },
}

export function pushText(kind: PushKind, locale: PushLocale, params: Record<string, string> = {}): Text {
  const t = TEXTS[kind][locale]
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (m, k: string) => params[k] ?? m)
  return { title: fill(t.title), body: fill(t.body) }
}
