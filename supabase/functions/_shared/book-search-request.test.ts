import { assertEquals } from '@std/assert'
import { parseBookSearchRequest } from './book-search-request.ts'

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
