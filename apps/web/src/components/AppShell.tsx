import { Outlet } from 'react-router'
import { TabBar } from './TabBar'
import { useAppBadge } from './useAppBadge'

/** 탭 바 + 화면. 탭 바(고정)에 내용이 가려지지 않도록 아래쪽을 비워 둔다. */
export function AppShell() {
  useAppBadge()
  return (
    <>
      <div className="pb-[calc(env(safe-area-inset-bottom)+6rem)]">
        <Outlet />
      </div>
      <TabBar />
    </>
  )
}
