import { t } from '../i18n'

/** 시안 v1.1 동그란 ‹ 뒤로 버튼 */
export function BackIconButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={t('book.back')} className="-ml-2 grid size-11 shrink-0 place-items-center self-start rounded-full bg-indigo-2">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 18l-6-6 6-6" />
      </svg>
    </button>
  )
}
