import type { Locale } from '../i18n'

export type KdcNames = Map<string, { ko: string; en: string }>

/** 서버(save_book_enrichment)와 같은 형식 검사 */
const KDC = /^\d{1,3}(\.\d+)?$/

/** KDC 번호 → 류(첫 글자)·강(앞 두 글자, 정수부 3자리 이상일 때) 이름. 이름표에 있는 것만. */
export function genreTags(kdc: string | null, names: KdcNames, locale: Locale): string[] {
  const code = kdc?.trim() ?? ''
  if (!KDC.test(code)) return []
  const keys = [code.slice(0, 1)]
  if ((code.split('.')[0] ?? '').length >= 3) keys.push(code.slice(0, 2))
  return keys.flatMap((k) => {
    const n = names.get(k)
    return n ? [n[locale]] : []
  })
}
