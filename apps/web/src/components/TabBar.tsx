import type { ReactNode } from 'react'
import { NavLink } from 'react-router'
import { t, type MessageKey } from '../i18n'

const svg = (children: ReactNode) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
)

const TABS: { to: string; label: MessageKey; icon: ReactNode }[] = [
  { to: '/', label: 'nav.home', icon: svg(<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10" />) },
  { to: '/shelf', label: 'nav.shelf', icon: svg(<path d="M4 4h4v16H4zM10 4h4v16h-4zM16.5 5l3.5 1-3.5 14-3.5-1z" />) },
  {
    to: '/status',
    label: 'nav.status',
    icon: svg(<><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></>),
  },
  { to: '/me', label: 'nav.me', icon: svg(<><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></>) },
]

/**
 * 하단 고정 탭 바. 현재 경로 탭은 aria-current="page"(NavLink)로 강조.
 * 화면 맨 아래까지 배경색으로 채워서, 스크롤된 내용이 탭 바 옆·아래로 비치지 않게 한다.
 */
export function TabBar() {
  return (
    <nav
      aria-label={t('nav.label')}
      className="fixed inset-x-0 bottom-0 z-20 bg-canvas px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex items-center justify-around rounded-xl border border-line bg-indigo px-1.5 py-1">
      {TABS.map(({ to, label, icon }) => (
        <NavLink
          key={to}
          to={to}
          end
          className={({ isActive }) =>
            `flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-xs font-bold ${
              isActive ? 'bg-primary text-on-primary' : 'text-ink-3'
            }`
          }
        >
          {icon}
          {t(label)}
        </NavLink>
      ))}
      </div>
    </nav>
  )
}
