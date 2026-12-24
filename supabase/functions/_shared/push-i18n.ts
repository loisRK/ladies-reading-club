import type { BookPushKind } from './outbox.ts'
import { particle, type ParticleKind } from './particle.ts'

export type PushLocale = 'ko' | 'en'
export type PushKind = 'test' | 'member_waiting' | 'member_approved' | BookPushKind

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
  book_coming: {
    ko: { title: '교환독서', body: '📥 {from}{from:이} 『{title}』{title:을} 보내 줄 거예요' },
    en: { title: 'Book Relay', body: '📥 {from} will send you "{title}"' },
  },
  book_requested: {
    ko: { title: '교환독서', body: '📦 {to}{to:이} 『{title}』{title:을} 읽고 싶대요. 보내 주세요' },
    en: { title: 'Book Relay', body: '📦 {to} wants to read "{title}". Please send it' },
  },
  book_received: {
    ko: { title: '교환독서', body: '✅ {to}{to:이} 『{title}』{title:을} 받았어요' },
    en: { title: 'Book Relay', body: '✅ {to} received "{title}"' },
  },
  book_receiver_changed: {
    ko: { title: '교환독서', body: '📦 『{title}』 받는 사람이 {to}{to:로} 바뀌었어요' },
    en: { title: 'Book Relay', body: '📦 "{title}" now goes to {to}' },
  },
  book_request_canceled: {
    ko: { title: '교환독서', body: '📦 {actor}{actor:이} 『{title}』 신청을 취소했어요. 보내지 않아도 돼요' },
    en: { title: 'Book Relay', body: '📦 {actor} canceled their request for "{title}". No need to send it' },
  },
  book_reclaim: {
    ko: { title: '교환독서', body: '🏠 {owner}{owner:이} 『{title}』{title:을} 돌려받고 싶대요. 돌려주세요' },
    en: { title: 'Book Relay', body: '🏠 {owner} would like "{title}" back. Please return it' },
  },
  book_sent: {
    ko: { title: '교환독서', body: "🚚 {from}{from:이} 『{title}』{title:을} 보냈어요. 받으면 '받았어요'를 눌러 주세요" },
    en: { title: 'Book Relay', body: '🚚 {from} sent "{title}". Tap "Got it" when it arrives' },
  },
  book_sent_many: {
    ko: { title: '교환독서', body: "🚚 {from}{from:이} 『{title}』 외 {more}권을 보냈어요. 받으면 '받았어요'를 눌러 주세요" },
    en: { title: 'Book Relay', body: '🚚 {from} sent "{title}" and {more} more. Tap "Got it" when they arrive' },
  },
  book_registered: {
    ko: { title: '교환독서', body: '📚 새 책 『{title}』{title:이} 등록됐어요' },
    en: { title: 'Book Relay', body: '📚 New book "{title}" was added' },
  },
  remind_send: {
    ko: { title: '교환독서', body: "📦 {to}{to:이} 『{title}』{title:을} 기다리고 있어요. 보내면 '보냈어요'를 눌러 주세요" },
    en: { title: 'Book Relay', body: "📦 {to} is waiting for \"{title}\". Tap 'Sent it' once you've sent it" },
  },
  remind_return: {
    ko: { title: '교환독서', body: "🏠 『{title}』 주인 {to}에게 돌려주세요. 보내면 '보냈어요'를 눌러 주세요" },
    en: { title: 'Book Relay', body: "🏠 Please return \"{title}\" to {to}. Tap 'Sent it' once you've sent it" },
  },
  remind_reading: {
    ko: { title: '교환독서', body: '📖 『{title}』 잘 읽고 있어요? 기다리는 친구가 {n}명 있어요' },
    en: { title: 'Book Relay', body: '📖 How\'s "{title}" going? {n} friend(s) are waiting' },
  },
  remind_receive: {
    ko: { title: '교환독서', body: "🚚 『{title}』 받았으면 '받았어요'를 눌러 주세요" },
    en: { title: 'Book Relay', body: "🚚 Got \"{title}\"? Tap 'Got it'" },
  },
}

export function pushText(kind: PushKind, locale: PushLocale, params: Record<string, string> = {}): Text {
  const t = TEXTS[kind][locale]
  const fill = (s: string) =>
    s.replace(/\{(\w+)(?::([이을로]))?\}/g, (m, k: string, p: string | undefined) => {
      const v = params[k]
      if (v === undefined) return m
      return p === undefined ? v : particle(v, p as ParticleKind)
    })
  return { title: fill(t.title), body: fill(t.body) }
}
