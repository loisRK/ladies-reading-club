// 시안 v1.1 온보딩 공용 조각
import type { ReactNode } from 'react'
import { t } from '../i18n'

/** 큰 제목 (줄바꿈은 문구의 \n 그대로) */
export function BigTitle({ children, size = 'xl', className = '' }: { children: ReactNode; size?: 'xl' | 'lg'; className?: string }) {
  const s = size === 'xl' ? 'text-[40px]' : 'text-[32px]'
  return <h1 className={`whitespace-pre-line ${s} leading-[1.1] font-black tracking-tight ${className}`}>{children}</h1>
}

/** 로그인 → 이름 → 알림 → 배송 정보 → 승인 대기 */
export const TOTAL_STEPS = 5

/** 진행 점 (n번째까지 켜짐). 읽기 프로그램에는 "n/total" 로 읽힌다. */
export function ProgressDots({ n, total }: { n: number; total: number }) {
  return (
    <div className="flex items-center gap-1.5">
      {Array.from({ length: total }, (_, i) => (
        <i key={i} aria-hidden="true" className={`h-1.5 rounded-full ${i < n ? 'w-6 bg-ink' : 'w-1.5 bg-ink-3'}`} />
      ))}
      <span className="sr-only">{t('onboarding.step', { n, total })}</span>
    </div>
  )
}

/** 방법 카드: 위에 작은 꼬리표 */
export function MethodCard({ tag, title, children }: { tag: string; title?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg bg-indigo p-5">
      <h2 className="self-start rounded-pill bg-indigo-2 px-2.5 py-1 text-[11px] font-extrabold tracking-wider text-green uppercase">{tag}</h2>
      {title && <p className="text-lg font-bold">{title}</p>}
      {children}
    </section>
  )
}

/** 번호 동그라미 + 설명 + (오른쪽) 그림 */
export function StepRow({ n, children, figure }: { n: number; children: ReactNode; figure?: ReactNode }) {
  return (
    <li className="flex flex-col gap-3 rounded-lg bg-indigo p-4">
      <p className="flex items-start gap-3 font-semibold">
        <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-extrabold text-on-primary">
          {n}
        </span>
        <span className="pt-0.5">{children}</span>
      </p>
      {figure}
    </li>
  )
}

/** + / – 접기 카드 */
export function Accordion({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <details className="group rounded-lg bg-indigo">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-5 py-4 font-bold [&::-webkit-details-marker]:hidden">
        {summary}
        <span aria-hidden="true" className="text-xl leading-none text-ink-2 group-open:hidden">+</span>
        <span aria-hidden="true" className="hidden text-xl leading-none text-ink-2 group-open:inline">–</span>
      </summary>
      <div className="flex flex-col gap-1 px-5 pb-4 text-sm leading-relaxed text-ink-2">{children}</div>
    </details>
  )
}

/** 앱 아이콘 */
export function AppIcon({ small = false }: { small?: boolean }) {
  return <img src="/icon-180.png" alt={t('install.fig.iconAlt')} className={small ? 'size-14 rounded-[16px]' : 'size-20 rounded-[22px]'} />
}
