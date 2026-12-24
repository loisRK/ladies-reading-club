import { assertEquals } from '@std/assert'
import { badgeField, outboxResult, outboxUrl, secretMatches } from './outbox.ts'

Deno.test('secretMatches', () => {
  assertEquals(secretMatches('abc', 'abc'), true)
  assertEquals(secretMatches('abd', 'abc'), false)
  assertEquals(secretMatches(null, 'abc'), false)
  assertEquals(secretMatches('abcd', 'abc'), false)
  assertEquals(secretMatches('', ''), false)
})

Deno.test('outboxUrl', () => {
  assertEquals(outboxUrl('member_waiting'), '/admin')
  assertEquals(outboxUrl('member_approved'), '/')
  assertEquals(outboxUrl('book_received', { book_id: '42' }), '/books/42')
  assertEquals(outboxUrl('book_registered', { book_id: '7' }), '/books/7')
  assertEquals(outboxUrl('book_coming', { book_id: '42' }), '/')
  assertEquals(outboxUrl('book_received', { book_id: '../x' }), '/')
  assertEquals(outboxUrl('book_received'), '/')
  assertEquals(outboxUrl('remind_reading', { book_id: '7' }), '/books/7')
  assertEquals(outboxUrl('remind_reading', { book_id: 'x' }), '/')
  assertEquals(outboxUrl('remind_reading'), '/')
  assertEquals(outboxUrl('remind_send', { book_id: '7' }), '/')
  assertEquals(outboxUrl('remind_return', { book_id: '7' }), '/')
  assertEquals(outboxUrl('remind_receive', { book_id: '7' }), '/')
})

Deno.test('outboxResult', () => {
  assertEquals(outboxResult({ ok: 0, gone: 0, failed: 0, subs: 0 }), { status: 'skipped', error: null })
  assertEquals(outboxResult({ ok: 1, gone: 0, failed: 1, subs: 2 }), { status: 'sent', error: null })
  assertEquals(outboxResult({ ok: 0, gone: 1, failed: 1, subs: 2 }), { status: 'failed', error: 'all_failed' })
  assertEquals(outboxResult({ ok: 0, gone: 1, failed: 0, subs: 1 }), { status: 'failed', error: 'all_failed' })
})

Deno.test('badgeField', () => {
  assertEquals(badgeField(2), { badge: 2 })
  assertEquals(badgeField(0), { badge: 0 })
})

Deno.test('badgeField-null', () => {
  assertEquals(badgeField(null), {})
  assertEquals(badgeField(-1), {})
  assertEquals(badgeField(1.5), {})
})
