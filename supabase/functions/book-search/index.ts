import { createClient } from '@supabase/supabase-js'
import { CORS, json } from '../_shared/http.ts'
import { findBooks } from '../_shared/book-find.ts'
import { parseBookSearchRequest } from '../_shared/book-search-request.ts'
import {
  detectNlError,
  detectUpstreamError,
  normalizeDetail,
  normalizeKeywords,
  normalizeNl,
  normalizeSearch,
  scrubSecrets,
} from '../_shared/library-normalize.ts'

// 문서(data4library.kr/apiUtilization)의 예시 주소가 http 이다.
const D4L = 'http://data4library.kr/api'
const NL = 'https://www.nl.go.kr/seoji/SearchApi.do'

type Fetched = { ok: true; raw: unknown } | { ok: false; detail: string }

// URL(키 포함)은 응답·로그에 절대 넣지 않는다.
async function getJson(url: URL): Promise<Fetched> {
  let res: Response
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(8000) })
  } catch (e) {
    return { ok: false, detail: e instanceof DOMException && e.name === 'TimeoutError' ? 'timeout' : 'network' }
  }
  if (!res.ok) return { ok: false, detail: `http_${res.status}` }
  try {
    return { ok: true, raw: await res.json() }
  } catch {
    return { ok: false, detail: 'invalid_json' }
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { status: 200, headers: CORS })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  // 로그인한 사용자만 (게이트웨이는 anon 키도 통과시킨다). 본문 파싱·외부 호출보다 먼저.
  const supaUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  if (!supaUrl || !anonKey) return json(500, { error: 'server_misconfigured' })
  const userClient = createClient(supaUrl, anonKey, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  })
  const { data: userData, error: userErr } = await userClient.auth.getUser()
  if (userErr || !userData.user) return json(401, { error: 'unauthorized' })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return json(400, { error: 'bad_request' })
  }
  const parsed = parseBookSearchRequest(body)
  if (!parsed) return json(400, { error: 'bad_request' })

  if (parsed.mode === 'find') {
    const d4lKey = Deno.env.get('DATA4LIBRARY_KEY')
    const nlKey = Deno.env.get('NL_KEY')
    if (!d4lKey || !nlKey) return json(500, { error: 'server_misconfigured' })
    const q = parsed.query
    const results = await findBooks(q, async (source, params) => {
      const u = source === 'd4l' ? new URL(`${D4L}/srchBooks`) : new URL(NL)
      const sp = source === 'd4l'
        ? new URLSearchParams({ authKey: d4lKey, format: 'json', pageNo: '1', pageSize: '10' })
        : new URLSearchParams({ cert_key: nlKey, result_style: 'json', page_no: '1', page_size: '10' })
      if (params.title) sp.set('title', params.title)
      if (params.author) sp.set('author', params.author)
      u.search = sp.toString()
      const r = await getJson(u)
      if (!r.ok) return null
      const err = source === 'd4l' ? detectUpstreamError(r.raw) : detectNlError(r.raw)
      return err ? null : r.raw
    })
    if (results === null) return json(502, { error: 'upstream' })
    return json(200, { results })
  }

  let url: URL
  if (parsed.mode === 'nl') {
    const key = Deno.env.get('NL_KEY')
    if (!key) return json(500, { error: 'server_misconfigured' })
    url = new URL(NL)
    url.search = new URLSearchParams({
      cert_key: key, result_style: 'json', page_no: '1', page_size: '1', isbn: parsed.isbn,
    }).toString()
  } else {
    const key = Deno.env.get('DATA4LIBRARY_KEY')
    if (!key) return json(500, { error: 'server_misconfigured' })
    const params = new URLSearchParams({ authKey: key, format: 'json' })
    if (parsed.mode === 'search') {
      url = new URL(`${D4L}/srchBooks`)
      params.set('title', parsed.query)
      params.set('pageNo', '1')
      params.set('pageSize', '10')
    } else if (parsed.mode === 'detail') {
      url = new URL(`${D4L}/srchDtlList`)
      params.set('isbn13', parsed.isbn)
      params.set('loaninfoYN', 'N')
    } else {
      url = new URL(`${D4L}/keywordList`)
      params.set('isbn13', parsed.isbn)
      params.set('additionalYN', 'N')
    }
    url.search = params.toString()
  }

  const r = await getJson(url)
  if (!r.ok) return json(502, { error: 'upstream', detail: r.detail })
  // 상위 오류 메시지 원문은 내보내지 않고 고정 코드만 쓴다.
  const upstreamErr = parsed.mode === 'nl' ? detectNlError(r.raw) : detectUpstreamError(r.raw)
  if (upstreamErr) return json(502, { error: 'upstream', detail: 'api_error' })

  const normalized = parsed.mode === 'search'
    ? normalizeSearch(r.raw)
    : parsed.mode === 'detail'
    ? normalizeDetail(r.raw)
    : parsed.mode === 'keywords'
    ? normalizeKeywords(r.raw)
    : normalizeNl(r.raw)
  return json(200, { normalized, raw: scrubSecrets(r.raw) })
})
