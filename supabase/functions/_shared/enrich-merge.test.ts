import { assert, assertEquals } from '@std/assert'
import { mergeEnrichment, normalizeKdc } from './enrich-merge.ts'
import { normalizeDetail, normalizeKeywords, normalizeNl, type NormalizedBook } from './library-normalize.ts'

const fx = async (name: string): Promise<unknown> =>
  (await import(`./fixtures/${name}`, { with: { type: 'json' } })).default

function book(over: Partial<NormalizedBook>): NormalizedBook {
  return {
    title: 't', author: null, publisher: null, isbn13: null, coverUrl: null,
    pubDate: null, kdc: null, pageCount: null, description: null, ...over,
  }
}

Deno.test('normalizeKdc: 숫자 형식만 통과', () => {
  assertEquals(normalizeKdc('813.7'), '813.7')
  assertEquals(normalizeKdc(' 813.7 '), '813.7')
  assertEquals(normalizeKdc('853'), '853')
  assertEquals(normalizeKdc(''), null)
  assertEquals(normalizeKdc('null'), null)
  assertEquals(normalizeKdc('8XX'), null)
  assertEquals(normalizeKdc(undefined), null)
  assertEquals(normalizeKdc(null), null)
})

Deno.test('kdc: 정보나루 우선, 없으면 국중도, 둘 다 없으면 null', () => {
  const none = { keywords: null }
  assertEquals(mergeEnrichment({ ...none, d4l: book({ kdc: '853' }), nl: book({ kdc: '813' }) }).kdc, '853')
  assertEquals(mergeEnrichment({ ...none, d4l: book({ kdc: '853' }), nl: book({ kdc: '813' }) }).source, 'library')
  const nl = mergeEnrichment({ ...none, d4l: book({ kdc: null }), nl: book({ kdc: '813.7' }) })
  assertEquals([nl.kdc, nl.source], ['813.7', 'nl'])
  const bad = mergeEnrichment({ ...none, d4l: book({ kdc: '8XX' }), nl: book({ kdc: '' }) })
  assertEquals([bad.kdc, bad.source], [null, null])
  const nothing = mergeEnrichment({ ...none, d4l: null, nl: null })
  assertEquals([nothing.kdc, nothing.source, nothing.pageCount, nothing.keywords], [null, null, null, []])
})

Deno.test('쪽수: 국중도 "xii, 320 p." → 320, 범위 밖 null, 정보나루 우선', () => {
  const nl = normalizeNl({ docs: [{ TITLE: 'x', PAGE: 'xii, 320 p.' }] })
  assertEquals(mergeEnrichment({ d4l: null, keywords: null, nl }).pageCount, 320)
  assertEquals(mergeEnrichment({ d4l: null, keywords: null, nl: book({ pageCount: 0 }) }).pageCount, null)
  assertEquals(mergeEnrichment({ d4l: null, keywords: null, nl: book({ pageCount: 6000 }) }).pageCount, null)
  assertEquals(
    mergeEnrichment({ d4l: book({ pageCount: 200 }), keywords: null, nl: book({ pageCount: 320 }) }).pageCount,
    200,
  )
})

Deno.test('키워드: 가중치 내림차순 10개, 중복은 큰 가중치 하나', () => {
  const kw = Array.from({ length: 12 }, (_, i) => ({ word: `w${i}`, weight: i + 1 }))
  kw.push({ word: 'w0', weight: 50 }, { word: 'w0', weight: 2 })
  const out = mergeEnrichment({ d4l: null, nl: null, keywords: kw }).keywords
  assertEquals(out.length, 10)
  assertEquals(out[0], { word: 'w0', weight: 50 })
  assertEquals(out.filter((k) => k.word === 'w0').length, 1)
  for (let i = 1; i < out.length; i++) assert(out[i - 1].weight >= out[i].weight)
})

Deno.test('실제 fixture(데미안): kdc는 숫자 형식, 키워드 1개 이상', async () => {
  const out = mergeEnrichment({
    d4l: normalizeDetail(await fx('real-d4l-detail-demian.json')),
    keywords: normalizeKeywords(await fx('real-d4l-keywords-demian.json')),
    nl: normalizeNl(await fx('real-nl-isbn-demian.json')),
  })
  assert(out.kdc !== null && /^\d{1,3}(\.\d+)?$/.test(out.kdc))
  assertEquals(out.source, 'library')
  assert(out.keywords.length >= 1)
})

Deno.test('신간 fixture: KDC 빈칸 → kdc null, 쪽수 420', async () => {
  const nl = normalizeNl(await fx('real-nl-title-new.json'))
  const out = mergeEnrichment({ d4l: null, keywords: null, nl })
  assertEquals([out.kdc, out.source, out.pageCount], [null, null, 420])
})
