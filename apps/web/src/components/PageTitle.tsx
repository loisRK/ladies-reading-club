import type { ReactNode } from 'react'

/** 탭 화면(홈·책장·나) 공통 제목 줄. 높이를 고정해 화면을 옮겨도 제목이 같은 자리에 있게 한다. */
export function PageTitle({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <header data-page-title className="flex min-h-12 items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">{title}</h1>
      {action}
    </header>
  )
}
