const svgProps = {
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
  className: 'size-6',
} as const

/** 펼친 책 — 표지로 보기 */
export function CoverViewIcon() {
  return (
    <svg {...svgProps}>
      <path d="M12 6.5C10.2 5.2 7.6 4.6 4 4.75v13.5c3.6-.15 6.2.45 8 1.75 1.8-1.3 4.4-1.9 8-1.75V4.75c-3.6-.15-6.2.45-8 1.75z" />
      <path d="M12 6.5V20" />
    </svg>
  )
}

/** 선반 위 책 — 책등으로 보기 */
export function SpineViewIcon() {
  return (
    <svg {...svgProps}>
      <rect x="3.5" y="4" width="4" height="15" rx="1" />
      <rect x="7.5" y="6" width="4" height="13" rx="1" />
      <path d="M13.2 7.4l3.6-1 3.3 12.1-3.6 1z" />
      <path d="M2.5 19h19" />
    </svg>
  )
}

/** 쌓아서 보기: 눕힌 책 세 권이 조금씩 어긋나게 쌓인 모양 */
export function StackViewIcon() {
  return (
    <svg {...svgProps}>
      <rect x="4" y="15" width="16" height="4" rx="1" />
      <rect x="5.5" y="10.5" width="13" height="4" rx="1" />
      <rect x="3.5" y="6" width="14" height="4" rx="1" />
    </svg>
  )
}
