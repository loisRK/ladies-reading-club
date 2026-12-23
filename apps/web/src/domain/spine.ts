import { seoulToday } from '../lib/date'
import type { LibraryBook } from './library'
import type { MemberId } from './types'

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** 책등 두께(px): 쪽수/12 를 18~44 로. 쪽수를 모르면 26. */
export function spineThickness(pageCount: number | null): number {
  if (!pageCount || pageCount <= 0) return 26
  return clamp(Math.round(pageCount / 12), 18, 44)
}

function hashString(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return h
}

/** 책등 높이(px) 200~232. 같은 책(ISBN, 없으면 id)이면 늘 같은 값. */
export function spineHeight(book: { id: number; isbn: string | null }): number {
  return (hashString(book.isbn ?? String(book.id)) % 33) + 200
}

export const SPINE_COLORS = 5

export function spineColorIndex(id: number): number {
  return hashString(String(id)) % SPINE_COLORS
}

/** 글자 폭 근사 (측정 없음): 한글·한자·가나 1, CJK 부호·전각 1, 공백 0.35, 그 외 0.65 */
function charUnits(ch: string): number {
  if (ch === ' ') return 0.35
  const c = ch.codePointAt(0) ?? 0
  const wide =
    (c >= 0xac00 && c <= 0xd7a3) || // 한글 음절
    (c >= 0x1100 && c <= 0x11ff) || // 한글 자모
    (c >= 0x3130 && c <= 0x318f) || // 호환 자모
    (c >= 0x3040 && c <= 0x30ff) || // 가나
    (c >= 0x4e00 && c <= 0x9fff) || // 한자
    (c >= 0x3000 && c <= 0x303f) || // CJK 부호 「」《》 등
    (c >= 0xff00 && c <= 0xff60) // 전각 문자
  return wide ? 1 : 0.65
}

const unitsOf = (s: string) => Array.from(s).reduce((sum, ch) => sum + charUnits(ch), 0)

/** 책등에 세로로 쓸 제목: `length` 는 제목이 들어갈 세로 길이(px), `thickness` 는 책등 두께(px). */
export function spineTitle(title: string, length: number, thickness: number): { text: string; fontPx: number } {
  const units = unitsOf(title)
  const fit = Math.floor(length / units)
  const fontPx = clamp(Math.min(14, thickness - 6, fit), 9, 14)
  if (units * 9 <= length) return { text: title, fontPx }
  // 9px 로도 안 들어감: 앞에서부터 …(1단위) 포함해 들어갈 때까지
  let text = ''
  let used = 1
  for (const ch of Array.from(title)) {
    const u = charUnits(ch)
    if ((used + u) * 9 > length) break
    text += ch
    used += u
  }
  return { text: `${text.trimEnd()}…`, fontPx: 9 }
}

/** 모임 책장 순서: 오래된 책이 왼쪽. 새 배열. */
export function clubSpineOrder(books: LibraryBook[]): LibraryBook[] {
  return [...books].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))
}

/** 쌓아서 보기 순서: 최근 책이 맨 위(배열 앞). 새 배열. */
export function stackOrder(books: LibraryBook[]): LibraryBook[] {
  return clubSpineOrder(books).reverse()
}

/** 쌓은 책을 실제 더미처럼 조금씩 좌우로 어긋나게: -12~12px, 같은 책이면 늘 같은 값. */
export function stackOffset(id: number): number {
  return (hashString(`stack:${id}`) % 25) - 12
}

/** 내 책장: 내가 읽은 책을 내 finishedAt 오름차순으로. 올해/모두 권수는 서울 기준. */
export function myShelf(books: LibraryBook[], me: MemberId, now: Date = new Date()): { books: LibraryBook[]; thisYear: number; total: number } {
  const year = seoulToday(now).slice(0, 4)
  const mine = books
    .map((book) => ({ book, finishedAt: book.reads.find((r) => r.member === me)?.finishedAt }))
    .filter((x): x is { book: LibraryBook; finishedAt: string } => x.finishedAt !== undefined)
    .sort((a, b) => (a.finishedAt < b.finishedAt ? -1 : a.finishedAt > b.finishedAt ? 1 : 0))
  const thisYear = mine.filter((x) => seoulToday(new Date(x.finishedAt)).slice(0, 4) === year).length
  return { books: mine.map((x) => x.book), thisYear, total: mine.length }
}
