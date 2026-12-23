import { assert, assertEquals } from '@std/assert'
import { type EnrichDeps, runEnrichment } from './enrich-run.ts'
import type { Fetched } from './fetch-json.ts'

const fx = async (name: string): Promise<unknown> =>
  (await import(`./fixtures/${name}`, { with: { type: 'json' } })).default

type Saved = Parameters<EnrichDeps['save']>[0]

function fake(over: Partial<EnrichDeps> = {}) {
  const calls = { claim: 0, detail: [] as string[], kw: [] as string[], nl: [] as string[], saved: [] as Saved[], failed: [] as string[] }
  const deps: EnrichDeps = {
    claim: (_id) => { calls.claim++; return Promise.resolve('9788937460449') },
    d4lDetail: (i) => { calls.detail.push(i); return Promise.resolve({ ok: false, detail: 'network' }) },
    d4lKeywords: (i) => { calls.kw.push(i); return Promise.resolve({ ok: false, detail: 'network' }) },
    nl: (i) => { calls.nl.push(i); return Promise.resolve({ ok: false, detail: 'network' }) },
    save: (a) => { calls.saved.push(a); return Promise.resolve() },
    fail: (_id, e) => { calls.failed.push(e); return Promise.resolve() },
    ...over,
  }
  return { deps, calls }
}

Deno.test('claim이 null이면 skipped, 외부 호출 없음', async () => {
  const { deps, calls } = fake({ claim: () => Promise.resolve(null) })
  assertEquals(await runEnrichment(1, deps), 'skipped')
  assertEquals(calls.detail.length + calls.kw.length + calls.nl.length, 0)
})

Deno.test('ISBN-10이면 정보나루엔 13자리, 국중도엔 원래 값', async () => {
  const { deps, calls } = fake({ claim: () => Promise.resolve('8936434268') })
  await runEnrichment(1, deps)
  assertEquals(calls.detail, ['9788936434267'])
  assertEquals(calls.kw, ['9788936434267'])
  assertEquals(calls.nl, ['8936434268'])
})

Deno.test('셋 다 성공하면 saved, raw에 세 키 있고 비밀 키 문자열 없음', async () => {
  const { deps, calls } = fake({
    d4lDetail: () => fx('real-d4l-detail-demian.json').then((raw) => ({ ok: true, raw }) as Fetched),
    d4lKeywords: () => fx('real-d4l-keywords-demian.json').then((raw) => ({ ok: true, raw }) as Fetched),
    nl: () => fx('real-nl-isbn-demian.json').then((raw) => ({ ok: true, raw }) as Fetched),
  })
  assertEquals(await runEnrichment(7, deps), 'saved')
  assertEquals(calls.saved.length, 1)
  const s = calls.saved[0]
  assertEquals(s.id, 7)
  assertEquals(Object.keys(s.raw).sort(), ['d4l_detail', 'd4l_keywords', 'nl'])
  const text = JSON.stringify(s.raw)
  assert(!text.includes('authKey') && !text.includes('cert_key'))
  assertEquals(calls.failed.length, 0)
})

Deno.test('정보나루 상세가 오류 본문이면 실패로 치고 국중도로 저장', async () => {
  const { deps, calls } = fake({
    d4lDetail: async () => ({ ok: true, raw: await fx('data4library-error.json') }),
    // 실제 응답은 KDC가 비어 있어서, 국중도가 KDC를 주는 경우를 위해 값만 채운다.
    nl: async () => {
      const raw = structuredClone(await fx('real-nl-isbn-demian.json')) as { docs: { KDC: string }[] }
      raw.docs[0].KDC = '853'
      return { ok: true, raw }
    },
  })
  assertEquals(await runEnrichment(1, deps), 'saved')
  const s = calls.saved[0]
  assertEquals(s.source, 'nl')
  assertEquals(s.kdc, '853')
  assert(!('d4l_detail' in s.raw))
})

Deno.test('셋 다 실패하면 failed, 저장 안 하고 고정 형식 오류 문자열', async () => {
  const { deps, calls } = fake({
    d4lDetail: () => Promise.resolve({ ok: false, detail: 'http_500' }),
    d4lKeywords: () => Promise.resolve({ ok: false, detail: 'timeout' }),
    nl: () => Promise.resolve({ ok: false, detail: 'network' }),
  })
  assertEquals(await runEnrichment(1, deps), 'failed')
  assertEquals(calls.saved.length, 0)
  assertEquals(calls.failed, ['d4l:http_500,kw:timeout,nl:network'])
})

Deno.test('신간: 정보나루 빈 결과 + 국중도 신간이면 kdc null, 쪽수 420', async () => {
  const { deps, calls } = fake({
    d4lDetail: async () => ({ ok: true, raw: await fx('real-d4l-empty.json') }),
    nl: async () => ({ ok: true, raw: await fx('real-nl-title-new.json') }),
  })
  assertEquals(await runEnrichment(1, deps), 'saved')
  assertEquals(calls.saved[0].kdc, null)
  assertEquals(calls.saved[0].pageCount, 420)
})

Deno.test('claim 뒤 save가 던지면 fail(internal) 한 번 기록하고 다시 던진다', async () => {
  const { deps, calls } = fake({
    nl: async () => ({ ok: true, raw: await fx('real-nl-isbn-demian.json') }) as Fetched,
    save: () => Promise.reject(new Error('boom')),
  })
  let thrown = false
  try { await runEnrichment(3, deps) } catch { thrown = true }
  assert(thrown)
  assertEquals(calls.failed, ['internal'])
})
