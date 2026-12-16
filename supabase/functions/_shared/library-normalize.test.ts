import { assert, assertEquals } from '@std/assert'
import {
  detectUpstreamError,
  normalizeDetail,
  normalizeKeywords,
  normalizeNl,
  normalizeSearch,
  parsePageCount,
} from './library-normalize.ts'

const fx = async (name: string): Promise<unknown> =>
  (await import(`./fixtures/${name}`, { with: { type: 'json' } })).default

Deno.test('검색 표본: 첫 항목에 title·isbn13·coverUrl', async () => {
  const list = normalizeSearch(await fx('data4library-search.json'))
  assert(list.length >= 1)
  assertEquals(list[0].title, '데미안')
  assertEquals(list[0].isbn13?.length, 13)
  assert(list[0].coverUrl)
  assertEquals(list[0].author, '헤르만 헤세 지음; 전영애 옮김')
  assertEquals(list[0].publisher, '민음사')
})

Deno.test('빈 bookImageURL은 coverUrl null', async () => {
  const list = normalizeSearch(await fx('data4library-search.json'))
  assertEquals(list[1].coverUrl, null)
})

Deno.test('빈 결과는 [], 오류 표본은 메시지 + 빈 배열', async () => {
  assertEquals(normalizeSearch(await fx('data4library-empty.json')), [])
  const err = await fx('data4library-error.json')
  assertEquals(typeof detectUpstreamError(err), 'string')
  assertEquals(normalizeSearch(err), [])
  assertEquals(detectUpstreamError(await fx('data4library-search.json')), null)
})

Deno.test('null/문자열 입력에도 예외 없음', () => {
  assertEquals(normalizeSearch(null), [])
  assertEquals(normalizeSearch('x'), [])
  assertEquals(normalizeDetail(undefined), null)
  assertEquals(normalizeKeywords(42), [])
  assertEquals(normalizeNl([]), null)
  assertEquals(detectUpstreamError('x'), null)
})

Deno.test('상세 표본: kdc는 class_no', async () => {
  const b = normalizeDetail(await fx('data4library-detail.json'))
  assert(b)
  assertEquals(b.kdc, '853.6')
  assertEquals(b.description, '자아를 찾아가는 청춘의 성장 이야기.')
  assertEquals(b.pubDate, '2000-11-30')
})

Deno.test('키워드 표본: weight는 number', async () => {
  const k = normalizeKeywords(await fx('data4library-keywords.json'))
  assertEquals(k.length, 3)
  assertEquals(k[0], { word: '성장', weight: 10.5 })
  assertEquals(typeof k[1].weight, 'number')
})

Deno.test('국중도 표본: pageCount·kdc', async () => {
  const b = normalizeNl(await fx('nl-seoji.json'))
  assert(b)
  assertEquals(b.pageCount, 320)
  assertEquals(b.kdc, '853')
  assertEquals(b.isbn13, '9788937460449')
  assertEquals(b.pubDate, '20001130')
  assertEquals(b.coverUrl, 'https://image.example.com/seoji/9788937460449.jpg')
  assertEquals(normalizeNl(await fx('nl-empty.json')), null)
})

Deno.test('parsePageCount', () => {
  assertEquals(parsePageCount('320 p.'), 320)
  assertEquals(parsePageCount('xii, 320 p.'), 320)
  assertEquals(parsePageCount('320쪽'), 320)
  assertEquals(parsePageCount('xii p.'), null)
  assertEquals(parsePageCount(''), null)
  assertEquals(parsePageCount(undefined), null)
})
