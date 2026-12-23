import { mergeEnrichment } from './enrich-merge.ts'
import { isbn10to13 } from './book-search-request.ts'
import type { Fetched } from './fetch-json.ts'
import {
  detectNlError,
  detectUpstreamError,
  normalizeDetail,
  normalizeKeywords,
  normalizeNl,
  scrubSecrets,
} from './library-normalize.ts'

export type EnrichDeps = {
  claim(id: number): Promise<string | null>
  d4lDetail(isbn13: string): Promise<Fetched>
  d4lKeywords(isbn13: string): Promise<Fetched>
  nl(isbn: string): Promise<Fetched>
  save(a: {
    id: number
    kdc: string | null
    pageCount: number | null
    keywords: { word: string; weight: number }[]
    raw: Record<string, unknown>
    source: 'library' | 'nl' | null
  }): Promise<void>
  fail(id: number, error: string): Promise<void>
}

// 성공(200)이어도 본문이 오류면 실패로 친다. 오류 원문은 남기지 않고 고정 코드만.
function checked(r: Fetched, detect: (raw: unknown) => string | null): Fetched {
  if (!r.ok) return r
  return detect(r.raw) ? { ok: false, detail: 'api_error' } : r
}

const label = (name: string, r: Fetched): string | null => (r.ok ? null : `${name}:${r.detail}`)

export async function runEnrichment(id: number, deps: EnrichDeps): Promise<'skipped' | 'saved' | 'failed'> {
  const isbn = await deps.claim(id)
  if (!isbn) return 'skipped'
  const isbn13 = isbn.length === 10 ? isbn10to13(isbn) : isbn

  try {
    const [detail, kw, nl] = await Promise.all([
      deps.d4lDetail(isbn13).then((r) => checked(r, detectUpstreamError)),
      deps.d4lKeywords(isbn13).then((r) => checked(r, detectUpstreamError)),
      deps.nl(isbn).then((r) => checked(r, detectNlError)),
    ])

    if (!detail.ok && !kw.ok && !nl.ok) {
      await deps.fail(id, [label('d4l', detail), label('kw', kw), label('nl', nl)].join(','))
      return 'failed'
    }

    const merged = mergeEnrichment({
      d4l: detail.ok ? normalizeDetail(detail.raw) : null,
      keywords: kw.ok ? normalizeKeywords(kw.raw) : null,
      nl: nl.ok ? normalizeNl(nl.raw) : null,
    })
    const raw: Record<string, unknown> = {}
    if (detail.ok) raw.d4l_detail = scrubSecrets(detail.raw)
    if (kw.ok) raw.d4l_keywords = scrubSecrets(kw.raw)
    if (nl.ok) raw.nl = scrubSecrets(nl.raw)

    await deps.save({
      id,
      kdc: merged.kdc,
      pageCount: merged.pageCount,
      keywords: merged.keywords,
      raw,
      source: merged.source,
    })
    return 'saved'
  } catch (e) {
    await deps.fail(id, 'internal').catch(() => {})
    throw e
  }
}
