// manifest·meta 태그처럼 CSS 변수를 쓸 수 없는 곳에서만 쓰는 값.
// tokens.css 와 같아야 하며 tokens.test.ts 가 이를 확인한다.
export const tokens = {
  canvas: '#0a0d3a',
  primary: '#5865f2',
  onPrimary: '#fff',
} as const
