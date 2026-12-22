import { assertEquals } from '@std/assert'
import { isbn10to13, parseBookSearchRequest } from './book-search-request.ts'

Deno.test('search: query 트림, 빈 값/100자 초과 거부', () => {
  assertEquals(parseBookSearchRequest({ mode: 'search', query: '  데미안 ' }), { mode: 'search', query: '데미안' })
  assertEquals(parseBookSearchRequest({ mode: 'search', query: '' }), null)
  assertEquals(parseBookSearchRequest({ mode: 'search', query: '   ' }), null)
  assertEquals(parseBookSearchRequest({ mode: 'search', query: 'a'.repeat(101) }), null)
  assertEquals(parseBookSearchRequest({ mode: 'search', query: 'a'.repeat(100) })?.mode, 'search')
  assertEquals(parseBookSearchRequest({ mode: 'search' }), null)
  assertEquals(parseBookSearchRequest({ mode: 'search', query: 5 }), null)
})

Deno.test('isbn: 하이픈 제거 후 숫자 10/13자리', () => {
  assertEquals(parseBookSearchRequest({ mode: 'detail', isbn: '978-89-374-6044-9' }), { mode: 'detail', isbn: '9788937460449' })
  assertEquals(parseBookSearchRequest({ mode: 'nl', isbn: '8937460440' }), { mode: 'nl', isbn: '8937460440' })
  assertEquals(parseBookSearchRequest({ mode: 'keywords', isbn: '9788937460449' })?.mode, 'keywords')
  assertEquals(parseBookSearchRequest({ mode: 'detail', isbn: '12345' }), null)
  assertEquals(parseBookSearchRequest({ mode: 'detail', isbn: '97889374604ab' }), null)
  assertEquals(parseBookSearchRequest({ mode: 'detail' }), null)
})

Deno.test('알 수 없는 mode / 객체 아님 거부', () => {
  assertEquals(parseBookSearchRequest({ mode: 'x', query: 'a' }), null)
  assertEquals(parseBookSearchRequest(null), null)
  assertEquals(parseBookSearchRequest('x'), null)
  assertEquals(parseBookSearchRequest([]), null)
})

Deno.test('ISBN-10 → ISBN-13 변환 (0-306-40615-2 ↔ 978-0-306-40615-7)', () => {
  assertEquals(isbn10to13('0306406152'), '9780306406157')
  assertEquals(parseBookSearchRequest({ mode: 'detail', isbn: '0-306-40615-2' }), { mode: 'detail', isbn: '9780306406157' })
  assertEquals(parseBookSearchRequest({ mode: 'keywords', isbn: '0306406152' }), { mode: 'keywords', isbn: '9780306406157' })
  assertEquals(parseBookSearchRequest({ mode: 'nl', isbn: '080442957x' }), { mode: 'nl', isbn: '080442957X' })
  assertEquals(parseBookSearchRequest({ mode: 'detail', isbn: '080442957X' }), { mode: 'detail', isbn: '9780804429573' })
  assertEquals(parseBookSearchRequest({ mode: 'detail', isbn: '97803064061X7' }), null)
})

Deno.test('find-mode: query 트림, 빈 값/101자 거부', () => {
  assertEquals(parseBookSearchRequest({ mode: 'find', query: '  고래 ' }), { mode: 'find', query: '고래' })
  assertEquals(parseBookSearchRequest({ mode: 'find', query: '' }), null)
  assertEquals(parseBookSearchRequest({ mode: 'find', query: '  ' }), null)
  assertEquals(parseBookSearchRequest({ mode: 'find', query: 'a'.repeat(101) }), null)
  assertEquals(parseBookSearchRequest({ mode: 'find', query: 'a'.repeat(100) })?.mode, 'find')
  assertEquals(parseBookSearchRequest({ mode: 'find' }), null)
})
