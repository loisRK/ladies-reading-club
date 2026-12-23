import { assert, assertEquals } from '@std/assert'
import {
  cleanAuthor,
  cleanTitle,
  type FoundBook,
  findBooks,
  findPlan,
  type FindLabel,
  type FindParams,
  foundFromD4l,
  foundFromNl,
  httpsCover,
  mergeFound,
} from './book-find.ts'

const fx = async (name: string): Promise<unknown> =>
  (await import(`./fixtures/${name}`, { with: { type: 'json' } })).default

const book = (o: Partial<FoundBook>): FoundBook => ({
  isbn13: null,
  title: 't',
  author: null,
  publisher: null,
  coverUrl: null,
  pubYear: null,
  ...o,
})

Deno.test('clean-title', () => {
  assertEquals(cleanTitle('주와 연 :청예 장편소설 '), '주와 연')
  assertEquals(cleanTitle('고래:천명관 장편소설'), '고래')
  assertEquals(cleanTitle('유쾌한 하녀 마리사:천명관 소설'), '유쾌한 하녀 마리사')
  assertEquals(cleanTitle('淨土를 찾아서:吳南洲 連作에세이'), '淨土를 찾아서')
  assertEquals(cleanTitle(':부제만'), ':부제만')
  assertEquals(cleanTitle('0 영 ZERO 零'), '0 영 ZERO 零')
  assertEquals(cleanTitle('가'.repeat(201)).length, 200)
})

Deno.test('clean-author', () => {
  assertEquals(cleanAuthor('저자 : 청예'), '청예')
  assertEquals(cleanAuthor('지은이: 천명관'), '천명관')
  assertEquals(cleanAuthor('천명관 (지은이)'), '천명관')
  assertEquals(cleanAuthor('저자 : 시마다 소지 ;역자 : 한희선;'), '시마다 소지, 한희선')
  assertEquals(
    cleanAuthor('원작자 : 구스미 마사유키;저자 : 다니구치 지로'),
    '구스미 마사유키, 다니구치 지로',
  )
  assertEquals(cleanAuthor('시마다 소지 지음 ;김소영 옮김'), '시마다 소지, 김소영')
  assertEquals(cleanAuthor(''), null)
  assertEquals(cleanAuthor(null), null)
  assertEquals(cleanAuthor('가'.repeat(101))?.length, 100)
})

Deno.test('https-cover', () => {
  assertEquals(httpsCover('http://image.aladin.co.kr/a.jpg'), 'https://image.aladin.co.kr/a.jpg')
  assertEquals(httpsCover(''), null)
  assertEquals(httpsCover('ftp://x'), null)
  assertEquals(httpsCover('https://x/' + 'a'.repeat(500)), null)
})

Deno.test('d4l-fixture', async () => {
  const list = foundFromD4l(await fx('real-d4l-title-juwayeon.json'))
  assert(list.length >= 1)
  assertEquals(list[0].isbn13, '9791168343887')
  assertEquals(list[0].title, '주와 연')
  assertEquals(list[0].author, '청예')
  assertEquals(list[0].pubYear, '2026')
  for (const b of list) assert(b.coverUrl === null || b.coverUrl.startsWith('https://'))
  assertEquals(foundFromD4l(await fx('real-d4l-empty.json')), [])
})

Deno.test('nl-fixture-drops-ebooks', async () => {
  const raw = await fx('real-nl-author-cheonmyeonggwan.json')
  const list = foundFromNl(raw)
  assert(list.length >= 1)
  const docs = (raw as { docs: Record<string, string>[] }).docs
  const ebookIsbns = docs.filter((d) => d.EBOOK_YN === 'Y').map((d) => d.EA_ISBN)
  assert(ebookIsbns.length >= 1)
  for (const b of list) {
    assert(b.isbn13 !== null && /^\d{13}$/.test(b.isbn13))
    assert(!ebookIsbns.includes(b.isbn13))
  }
  assertEquals(foundFromNl(await fx('real-nl-empty.json')), [])
  const n = foundFromNl(await fx('real-nl-title-new.json'))
  assertEquals(n[0].author, '시마다 소지, 한희선')
  assertEquals(n[0].pubYear, '2026')
})

Deno.test('merge-dedupe-order', () => {
  const a = book({ isbn13: '9780000000001', title: 'A', coverUrl: 'https://x/a.jpg' })
  const a2 = book({ isbn13: '9780000000001', title: 'A2', publisher: 'p' })
  const b = book({ isbn13: '9780000000002', title: 'B' })
  const out = mergeFound([[a], [a2], [b]])
  assertEquals(out.length, 2)
  assertEquals(out[0].coverUrl, 'https://x/a.jpg')
  assertEquals(out[0].publisher, 'p')
  assertEquals(out[0].title, 'A')
  assertEquals(out[1].title, 'B')
})

Deno.test('merge-isbn10-and-13', () => {
  const nl = foundFromNl({
    docs: [{ TITLE: '책', EA_ISBN: '8982819278', EBOOK_YN: 'N', AUTHOR: '가' }],
  })
  assertEquals(nl[0].isbn13, '9788982819278')
  const d4l = book({ isbn13: '9788982819278', coverUrl: 'https://c/x.jpg' })
  const out = mergeFound([[d4l], nl])
  assertEquals(out.length, 1)
  assertEquals(out[0].coverUrl, 'https://c/x.jpg')
})

Deno.test('merge-limit', () => {
  const many = Array.from({ length: 40 }, (_, i) =>
    book({ isbn13: String(9780000000000 + i), title: `b${i}` }))
  assertEquals(mergeFound([many]).length, 30)
})

Deno.test('merge-null-isbn-kept', () => {
  const out = mergeFound([[book({ title: 'x' }), book({ title: 'x' })]])
  assertEquals(out.length, 2)
})

Deno.test('nl-fixture-cover', async () => {
  const raw = (await fx('real-nl-title-juwayeon.json')) as { docs: Record<string, string>[] }
  // 표지가 있는 항목은 전자책이라 걸러지므로, 종이책으로 바꿔서 확인한다
  const docs: Record<string, string>[] = raw.docs.map((d) => ({ ...d, EBOOK_YN: 'N' }))
  const list = foundFromNl({ docs })
  const withUrl = docs.find((d) => d.TITLE_URL !== '')!
  const hit = list.find((b) => b.isbn13 === withUrl.EA_ISBN)!
  assertEquals(hit.coverUrl, withUrl.TITLE_URL.replace('http://', 'https://'))
  for (const d of docs.filter((d) => d.TITLE_URL === '')) {
    assertEquals(list.find((b) => b.isbn13 === d.EA_ISBN)!.coverUrl, null)
  }
})

const fetchFrom = (
  map: Record<string, unknown | null>,
  calls: string[] = [],
) =>
(source: 'd4l' | 'nl', _params: FindParams, label: FindLabel): Promise<unknown | null> => {
  calls.push(`${source}:${label}`)
  return Promise.resolve(map[`${source}:${label}`] ?? null)
}

const realMap = async () => ({
  'd4l:title': await fx('real-d4l-title-juwayeon.json'),
  'nl:title': await fx('real-nl-title-juwayeon.json'),
  'd4l:author': await fx('real-d4l-author-cheonmyeonggwan.json'),
  'nl:author': await fx('real-nl-author-cheonmyeonggwan.json'),
})

Deno.test('merge-order: 정보나루 제목 결과가 먼저', async () => {
  const map = await realMap()
  const res = await findBooks('주와 연', fetchFrom(map))
  assert(res && res.length > 0)
  assertEquals(res[0].isbn13, foundFromD4l(map['d4l:title'])[0].isbn13)
})

Deno.test('partial-failure-keeps-results: 정보나루 둘 다 실패해도 국중도 결과', async () => {
  const map = await realMap()
  const res = await findBooks('주와 연', fetchFrom({ ...map, 'd4l:title': null, 'd4l:author': null }))
  assert(res !== null && res.length > 0)
  assertEquals(res[0].isbn13, foundFromNl(map['nl:title'])[0].isbn13)
})

Deno.test('all-failed-502: 넷 다 실패면 null', async () => {
  assertEquals(await findBooks('주와 연', fetchFrom({})), null)
})

Deno.test('empty-is-not-failure: 넷 다 0건이면 []', async () => {
  const e = await fx('real-d4l-empty.json')
  const n = await fx('real-nl-empty.json')
  const res = await findBooks('주와 연', fetchFrom({ 'd4l:title': e, 'nl:title': n, 'd4l:author': e, 'nl:author': n }))
  assertEquals(res, [])
})

Deno.test('calls-four: 정확히 네 번, 조합 네 가지', async () => {
  const calls: string[] = []
  await findBooks('고래', fetchFrom({}, calls))
  assertEquals(calls.slice().sort(), ['d4l:author', 'd4l:title', 'nl:author', 'nl:title'])
})

Deno.test('split-plan: 한 단어면 4번, 두 단어 이상이면 나눠 찾기 4번 더', () => {
  assertEquals(findPlan('고래').map((p) => p.label), ['title', 'title', 'author', 'author'])
  const plan = findPlan('  고래   천명관 ')
  assertEquals(plan.length, 8)
  // 나눠 찾기가 먼저: 앞=제목·끝=저자, 첫=저자·나머지=제목
  assertEquals(plan.slice(0, 4).map((p) => [p.source, p.label, p.params]), [
    ['d4l', 'split1', { title: '고래', author: '천명관' }],
    ['nl', 'split1', { title: '고래', author: '천명관' }],
    ['d4l', 'split2', { author: '고래', title: '천명관' }],
    ['nl', 'split2', { author: '고래', title: '천명관' }],
  ])
  assertEquals(plan.slice(4).map((p) => [p.source, p.label, p.params]), [
    ['d4l', 'title', { title: '고래 천명관' }],
    ['nl', 'title', { title: '고래 천명관' }],
    ['d4l', 'author', { author: '고래 천명관' }],
    ['nl', 'author', { author: '고래 천명관' }],
  ])
  assertEquals(findPlan('주와 연 청예')[0].params, { title: '주와 연', author: '청예' })
  assertEquals(findPlan('천명관 고래')[2].params, { author: '천명관', title: '고래' })
})

Deno.test('split-first: 나눠 찾은 결과가 목록 맨 위', async () => {
  const map = await realMap()
  const res = await findBooks('주와 연 청예', fetchFrom({ 'd4l:split1': map['d4l:author'], 'nl:title': map['nl:title'] }))
  assert(res && res.length > 0)
  assertEquals(res[0].isbn13, foundFromD4l(map['d4l:author'])[0].isbn13)
})

Deno.test('calls-eight: 두 단어면 정확히 여덟 번', async () => {
  const calls: string[] = []
  await findBooks('고래 천명관', fetchFrom({}, calls))
  assertEquals(calls.length, 8)
})
