import type { ReactNode } from 'react'

/** 설치 안내용 단순 그림. 색은 토큰 클래스(currentColor)만 쓴다. 글로 이미 설명하므로 스크린 리더에는 숨긴다. */
function Figure({ testId, children }: { testId?: string; children: ReactNode }) {
  return (
    <svg
      data-testid={testId}
      aria-hidden="true"
      viewBox="0 0 160 90"
      className="h-auto w-full max-w-60 rounded-md bg-onyx text-ink"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  )
}

const Dots = ({ x, y }: { x: number; y: number }) => (
  <g fill="currentColor" stroke="none">
    <circle cx={x - 6} cy={y} r="2" />
    <circle cx={x} cy={y} r="2" />
    <circle cx={x + 6} cy={y} r="2" />
  </g>
)

const ShareGlyph = ({ x, y }: { x: number; y: number }) => (
  <g>
    <path d={`M${x - 5} ${y} v8 h10 v-8`} />
    <path d={`M${x} ${y + 5} v-12 m-4 4 l4 -4 l4 4`} />
  </g>
)

/** 앱 안 화면의 오른쪽 위 ··· 버튼 */
export function FigureTopRightDots() {
  return (
    <Figure>
      <rect x="10" y="8" width="140" height="74" rx="6" className="text-ink-3" />
      <Dots x={136} y={20} />
      <circle cx="136" cy="20" r="11" className="text-green" />
      <path d="M118 36 l12 -10" className="text-green" />
    </Figure>
  )
}

/** 앱 안 화면의 오른쪽 아래 ··· 버튼 */
export function FigureBottomRightDots() {
  return (
    <Figure>
      <rect x="10" y="8" width="140" height="74" rx="6" className="text-ink-3" />
      <Dots x={136} y={72} />
      <circle cx="136" cy="72" r="11" className="text-green" />
      <path d="M118 56 l12 10" className="text-green" />
    </Figure>
  )
}

/** Safari 주소창에 붙여넣기 */
export function FigurePasteInSafari() {
  return (
    <Figure>
      <rect x="14" y="30" width="132" height="26" rx="13" className="text-ink-2" />
      <path d="M28 43 h60" className="text-ink-3" />
      <rect x="92" y="14" width="46" height="12" rx="6" className="text-green" />
      <path d="M100 20 h30" className="text-green" />
    </Figure>
  )
}

/** 하단 툴바형: 공유 버튼이 화면 아래 가운데 */
export function FigureShareToolbar() {
  return (
    <Figure testId="figure-share-toolbar">
      <rect x="10" y="6" width="140" height="56" rx="6" className="text-ink-3" />
      <path d="M10 68 h140" className="text-ink-3" />
      <path d="M26 78 l-5 0 m0 0 l4 -4 m-4 4 l4 4" className="text-ink-2" />
      <g className="text-green">
        <circle cx="80" cy="76" r="9" />
        <ShareGlyph x={80} y={73} />
      </g>
      <path d="M134 78 h8 m-8 -3 h8" className="text-ink-2" />
    </Figure>
  )
}

/** ··· 메뉴형: 공유 버튼이 오른쪽 아래 ··· 안에 */
export function FigureShareMenu() {
  return (
    <Figure testId="figure-share-menu">
      <rect x="10" y="6" width="140" height="56" rx="6" className="text-ink-3" />
      <path d="M10 68 h140" className="text-ink-3" />
      <path d="M26 78 h64" className="text-ink-2" />
      <g className="text-green">
        <circle cx="136" cy="77" r="9" />
        <Dots x={136} y={77} />
      </g>
    </Figure>
  )
}

/** 공유 시트에서 "홈 화면에 추가" 항목이 강조된 모습 */
export function FigureAddToHomeRow() {
  return (
    <Figure>
      <rect x="20" y="10" width="120" height="70" rx="8" className="text-ink-3" />
      <path d="M32 24 h96 M32 38 h96" className="text-ink-3" />
      <rect x="28" y="48" width="104" height="20" rx="6" className="text-green" />
      <rect x="34" y="53" width="10" height="10" rx="2" className="text-green" />
      <path d="M52 58 h60" className="text-green" />
    </Figure>
  )
}

/** 추가 확인 화면: 오른쪽 위 "추가" */
export function FigureAddButton() {
  return (
    <Figure>
      <rect x="20" y="8" width="120" height="76" rx="8" className="text-ink-3" />
      <path d="M30 20 h18" className="text-ink-2" />
      <rect x="104" y="14" width="26" height="12" rx="6" className="text-green" />
      <path d="M110 20 h14" className="text-green" />
      <rect x="32" y="40" width="22" height="22" rx="5" className="text-ink-2" />
      <path d="M62 46 h56 M62 56 h40" className="text-ink-3" />
    </Figure>
  )
}

/** 홈 화면에 생긴 앱 아이콘 */
export function FigureHomeIcon() {
  return (
    <Figure>
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={20 + i * 34} y="18" width="22" height="22" rx="6" className="text-ink-3" />
      ))}
      {[0, 1, 2].map((i) => (
        <rect key={i} x={20 + i * 34} y="52" width="22" height="22" rx="6" className="text-ink-3" />
      ))}
      <rect x="122" y="52" width="22" height="22" rx="6" className="text-green" />
    </Figure>
  )
}

/** 아래를 가리키며 움직이는 화살표 */
export function ArrowDown() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-8 text-green" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4 v14 m-6 -6 l6 6 l6 -6" />
    </svg>
  )
}
