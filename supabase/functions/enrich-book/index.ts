import { createClient } from '@supabase/supabase-js'
import { CORS, json } from '../_shared/http.ts'
import { secretMatches } from '../_shared/outbox.ts'
import { getJson } from '../_shared/fetch-json.ts'
import { type EnrichDeps, runEnrichment } from '../_shared/enrich-run.ts'

// 문서(data4library.kr/apiUtilization)의 예시 주소가 http 이다.
const D4L = 'http://data4library.kr/api'
const NL = 'https://www.nl.go.kr/seoji/SearchApi.do'

function parseBookId(body: unknown): number | null {
  if (typeof body !== 'object' || body === null) return null
  const id = (body as { bookId?: unknown }).bookId
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : null
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { status: 200, headers: CORS })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const secret = Deno.env.get('OUTBOX_SECRET')
  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const d4lKey = Deno.env.get('DATA4LIBRARY_KEY')
  const nlKey = Deno.env.get('NL_KEY')
  if (!secret || !url || !serviceKey || !d4lKey || !nlKey) return json(500, { error: 'server_misconfigured' })
  if (!secretMatches(req.headers.get('x-outbox-secret'), secret)) return json(401, { error: 'unauthorized' })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return json(400, { error: 'bad_request' })
  }
  const bookId = parseBookId(body)
  if (bookId === null) return json(400, { error: 'bad_request' })

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } })
  const d4l = (path: string, params: Record<string, string>) => {
    const u = new URL(`${D4L}/${path}`)
    u.search = new URLSearchParams({ authKey: d4lKey, format: 'json', ...params }).toString()
    return getJson(u)
  }

  const deps: EnrichDeps = {
    async claim(id) {
      const { data, error } = await admin.rpc('claim_book_enrichment', { p_book_id: id })
      if (error) throw new Error('claim')
      return typeof data === 'string' && data ? data : null
    },
    d4lDetail: (isbn13) => d4l('srchDtlList', { isbn13, loaninfoYN: 'N' }),
    d4lKeywords: (isbn13) => d4l('keywordList', { isbn13, additionalYN: 'N' }),
    nl(isbn) {
      const u = new URL(NL)
      u.search = new URLSearchParams({
        cert_key: nlKey, result_style: 'json', page_no: '1', page_size: '1', isbn,
      }).toString()
      return getJson(u)
    },
    async save(a) {
      const { error } = await admin.rpc('save_book_enrichment', {
        p_book_id: a.id,
        p_kdc: a.kdc,
        p_page_count: a.pageCount,
        p_keywords: a.keywords,
        p_raw: a.raw,
        p_source: a.source,
      })
      if (error) throw new Error('save')
    },
    async fail(id, message) {
      const { error } = await admin.rpc('fail_book_enrichment', { p_book_id: id, p_error: message })
      if (error) throw new Error('fail')
    },
  }

  try {
    return json(200, { result: await runEnrichment(bookId, deps) })
  } catch (e) {
    console.error('enrich failed', e instanceof Error ? e.message : 'unknown')
    return json(500, { error: 'server_error' })
  }
})
