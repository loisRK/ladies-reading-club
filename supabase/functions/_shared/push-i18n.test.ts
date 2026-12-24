import { assertEquals } from '@std/assert'
import { pushText } from './push-i18n.ts'

Deno.test('pushText en', () => {
  assertEquals(pushText('test', 'en'), { title: 'Book Relay', body: 'Notifications work! 📚' })
})
Deno.test('pushText ko', () => {
  assertEquals(pushText('test', 'ko'), { title: '교환독서', body: '알림이 잘 와요! 📚' })
})
Deno.test('ko/en have same keys', () => {
  assertEquals(Object.keys(pushText('test', 'ko')).sort(), Object.keys(pushText('test', 'en')).sort())
})

Deno.test('pushText outbox kinds', () => {
  assertEquals(pushText('member_waiting', 'ko', { name: '모모' }).body, '🙋 모모님이 승인을 기다려요')
  assertEquals(pushText('member_waiting', 'en', { name: 'Momo' }).body, '🙋 Momo is waiting to join')
  assertEquals(pushText('member_approved', 'ko').body, '승인됐어요! 지금 바로 둘러보세요 📚')
  assertEquals(pushText('member_approved', 'en').body, "You're in! Take a look around 📚")
  assertEquals(pushText('member_approved', 'ko').title, '교환독서')
  assertEquals(pushText('member_approved', 'en').title, 'Book Relay')
})

const BOOK_KINDS = [
  'book_coming',
  'book_requested',
  'book_received',
  'book_receiver_changed',
  'book_request_canceled',
  'book_reclaim',
  'book_sent',
  'book_sent_many',
  'book_registered',
  'remind_send',
  'remind_return',
  'remind_reading',
  'remind_receive',
] as const

Deno.test('pushText book kinds ko', () => {
  assertEquals(pushText('book_coming', 'ko', { from: '모모', title: '고래' }).body, '📥 모모가 『고래』를 보내 줄 거예요')
  assertEquals(pushText('book_requested', 'ko', { to: '밤톨', title: '주와 연' }).body, '📦 밤톨이 『주와 연』을 읽고 싶대요. 보내 주세요')
  assertEquals(pushText('book_received', 'ko', { to: '콩이', title: '궤도' }).body, '✅ 콩이가 『궤도』를 받았어요')
  assertEquals(pushText('book_receiver_changed', 'ko', { to: '밤톨', title: '고래' }).body, '📦 『고래』 받는 사람이 밤톨로 바뀌었어요')
  assertEquals(pushText('book_request_canceled', 'ko', { actor: '두부', title: '고래' }).body, '📦 두부가 『고래』 신청을 취소했어요. 보내지 않아도 돼요')
  assertEquals(pushText('book_reclaim', 'ko', { owner: '보리', title: '궤도' }).body, '🏠 보리가 『궤도』를 돌려받고 싶대요. 돌려주세요')
  assertEquals(pushText('book_registered', 'ko', { title: '주와 연' }).body, '📚 새 책 『주와 연』이 등록됐어요')
  assertEquals(pushText('book_coming', 'ko', { from: '모모', title: '고래' }).title, '교환독서')
})
Deno.test('pushText book kinds en', () => {
  assertEquals(pushText('book_coming', 'en', { from: 'Momo', title: 'Whale' }).body, '📥 Momo will send you "Whale"')
  assertEquals(pushText('book_requested', 'en', { to: 'Bam', title: 'Whale' }).body, '📦 Bam wants to read "Whale". Please send it')
  assertEquals(pushText('book_received', 'en', { to: 'Kong', title: 'Whale' }).body, '✅ Kong received "Whale"')
  assertEquals(pushText('book_receiver_changed', 'en', { to: 'Bam', title: 'Whale' }).body, '📦 "Whale" now goes to Bam')
  assertEquals(pushText('book_request_canceled', 'en', { actor: 'Tofu', title: 'Whale' }).body, '📦 Tofu canceled their request for "Whale". No need to send it')
  assertEquals(pushText('book_reclaim', 'en', { owner: 'Bori', title: 'Whale' }).body, '🏠 Bori would like "Whale" back. Please return it')
  assertEquals(pushText('book_registered', 'en', { title: 'Whale' }).body, '📚 New book "Whale" was added')
  assertEquals(pushText('book_coming', 'en', { from: 'Momo', title: 'Whale' }).title, 'Book Relay')
})
Deno.test('pushText-fallback-particle', () => {
  assertEquals(pushText('book_registered', 'ko', { title: 'Dune' }).body, '📚 새 책 『Dune』이(가) 등록됐어요')
})
Deno.test('every kind has ko and en with same placeholders', () => {
  const names = (s: string): string[] =>
    [...new Set([...s.matchAll(/\{(\w+)(?::[이을로])?\}/g)].map((m) => m[1]))].sort()
  for (const kind of BOOK_KINDS) {
    const ko = pushText(kind, 'ko').body
    const en = pushText(kind, 'en').body
    assertEquals(names(ko), names(en), kind)
    assertEquals(names(ko).length > 0, true, kind)
  }
})

Deno.test('book_sent: 한 권·여러 권 문구', () => {
  assertEquals(pushText('book_sent', 'ko', { from: '모모', title: '고래' }).body, "🚚 모모가 『고래』를 보냈어요. 받으면 '받았어요'를 눌러 주세요")
  assertEquals(pushText('book_sent_many', 'ko', { from: '두부', title: '궤도', more: '2' }).body, "🚚 두부가 『궤도』 외 2권을 보냈어요. 받으면 '받았어요'를 눌러 주세요")
  assertEquals(pushText('book_sent', 'en', { from: 'Momo', title: 'Whale' }).body, '🚚 Momo sent "Whale". Tap "Got it" when it arrives')
})

Deno.test('리마인드 4종 문구', () => {
  assertEquals(pushText('remind_send', 'ko', { to: '모모', title: '고래' }).body, "📦 모모가 『고래』를 기다리고 있어요. 보내면 '보냈어요'를 눌러 주세요")
  assertEquals(pushText('remind_return', 'ko', { to: '밤톨', title: '궤도' }).body, "🏠 『궤도』 주인 밤톨에게 돌려주세요. 보내면 '보냈어요'를 눌러 주세요")
  assertEquals(pushText('remind_reading', 'ko', { title: '고래', n: '2' }).body, '📖 『고래』 잘 읽고 있어요? 기다리는 친구가 2명 있어요')
  assertEquals(pushText('remind_receive', 'ko', { title: '궤도' }).body, "🚚 『궤도』 받았으면 '받았어요'를 눌러 주세요")
  assertEquals(pushText('remind_send', 'en', { to: '모모', title: '고래' }).body, "📦 모모 is waiting for \"고래\". Tap 'Sent it' once you've sent it")
  assertEquals(pushText('remind_return', 'en', { to: '밤톨', title: '궤도' }).body, "🏠 Please return \"궤도\" to 밤톨. Tap 'Sent it' once you've sent it")
  assertEquals(pushText('remind_reading', 'en', { title: '고래', n: '2' }).body, '📖 How\'s "고래" going? 2 friend(s) are waiting')
  assertEquals(pushText('remind_receive', 'en', { title: '궤도' }).body, "🚚 Got \"궤도\"? Tap 'Got it'")
  assertEquals(pushText('remind_send', 'ko').title, '교환독서')
  assertEquals(pushText('remind_send', 'en').title, 'Book Relay')
})
