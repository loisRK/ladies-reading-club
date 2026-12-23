import type { NormalizedBook } from './library-normalize.ts'

export type Enrichment = {
  kdc: string | null
  source: 'library' | 'nl' | null
  pageCount: number | null
  keywords: { word: string; weight: number }[]
}

const MAX_KEYWORDS = 10
const MAX_PAGES = 5000

/** trim 후 숫자(.소수) 형식만 KDC로 인정. 그 외는 null. */
export function normalizeKdc(v: string | null | undefined): string | null {
  const t = v?.trim()
  return t && /^\d{1,3}(\.\d+)?$/.test(t) ? t : null
}

function validPages(n: number | null | undefined): number | null {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= MAX_PAGES ? n : null
}

function topKeywords(list: { word: string; weight: number }[] | null) {
  const best = new Map<string, number>()
  for (const { word, weight } of list ?? []) {
    const prev = best.get(word)
    if (prev === undefined || weight > prev) best.set(word, weight)
  }
  return [...best]
    .map(([word, weight]) => ({ word, weight }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, MAX_KEYWORDS)
}

/** 정보나루 우선, 없으면 국중도로 보완. */
export function mergeEnrichment(i: {
  d4l: NormalizedBook | null
  keywords: { word: string; weight: number }[] | null
  nl: NormalizedBook | null
}): Enrichment {
  const libKdc = normalizeKdc(i.d4l?.kdc)
  const nlKdc = libKdc ? null : normalizeKdc(i.nl?.kdc)
  return {
    kdc: libKdc ?? nlKdc,
    source: libKdc ? 'library' : nlKdc ? 'nl' : null,
    pageCount: validPages(i.d4l?.pageCount) ?? validPages(i.nl?.pageCount),
    keywords: topKeywords(i.keywords),
  }
}
