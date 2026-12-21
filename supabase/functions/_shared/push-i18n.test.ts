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
