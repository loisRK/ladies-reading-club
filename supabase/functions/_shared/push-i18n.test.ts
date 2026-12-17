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
