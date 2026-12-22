// 한국어 조사(이/가, 을/를, (으)로). 이름·제목 끝 글자의 받침으로 고른다. 웹 withSubject와 같은 규칙.
const HANGUL_START = 0xac00
const HANGUL_END = 0xd7a3
const RIEUL_FINAL = 8

export type ParticleKind = '이' | '을' | '로'

/** 조사만 돌려준다. 한글이 아니면 '이(가)'·'을(를)'·'(으)로', 빈 문자열이면 ''. */
export function particle(word: string, kind: ParticleKind): string {
  if (word === '') return ''
  const code = word.charCodeAt(word.length - 1)
  if (code < HANGUL_START || code > HANGUL_END) {
    return kind === '이' ? '이(가)' : kind === '을' ? '을(를)' : '(으)로'
  }
  const final = (code - HANGUL_START) % 28
  if (kind === '이') return final === 0 ? '가' : '이'
  if (kind === '을') return final === 0 ? '를' : '을'
  return final === 0 || final === RIEUL_FINAL ? '로' : '으로'
}
