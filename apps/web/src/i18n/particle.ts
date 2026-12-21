// 한국어 주격 조사(이/가). 이름 끝 글자의 받침으로 고른다.
const HANGUL_START = 0xac00
const HANGUL_END = 0xd7a3

/** 이름 뒤에 주격 조사를 붙인 문자열. 받침 있으면 '이', 없으면 '가', 한글이 아니면 '이(가)'. */
export function withSubject(name: string): string {
  if (name === '') return ''
  const code = name.charCodeAt(name.length - 1)
  if (code < HANGUL_START || code > HANGUL_END) return `${name}이(가)`
  return `${name}${(code - HANGUL_START) % 28 === 0 ? '가' : '이'}`
}
