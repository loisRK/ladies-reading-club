import { statusBadgeKey } from '../domain/shelf'
import type { BookStatus } from '../domain/types'
import { t } from '../i18n'

// 상태 점 색 (시안 .badge i)
const DOT: Record<BookStatus, string> = {
  READING: 'bg-primary',
  READY_TO_PASS: 'bg-magenta',
  IN_TRANSIT: 'bg-magenta',
  RETURNING: 'bg-magenta',
  HOLDING: 'bg-link',
  AT_HOME: 'bg-link',
  ARCHIVED: 'bg-ink-3',
}

/** 시안 v1.1 상태 배지: 색 점 + 짧은 상태 */
export function StatusBadge({ status }: { status: BookStatus }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg bg-indigo-2 px-2.5 py-1 text-[13px] font-semibold whitespace-nowrap">
      <i aria-hidden="true" className={`size-[7px] rounded-full ${DOT[status]}`} />
      {t(statusBadgeKey(status))}
    </span>
  )
}
