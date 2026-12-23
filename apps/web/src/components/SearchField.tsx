/** 시안 v1.1 돋보기 검색칸 */
export function SearchField({
  value,
  onChange,
  placeholder,
  label,
  autoFocus,
  maxLength,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  label: string
  autoFocus?: boolean
  maxLength?: number
}) {
  return (
    <label className="flex h-[50px] items-center gap-2.5 rounded-lg bg-indigo px-4">
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className="shrink-0 text-ink-3">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </svg>
      <input
        type="search"
        autoFocus={autoFocus}
        maxLength={maxLength}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className="min-w-0 grow bg-transparent text-base outline-none placeholder:text-ink-3"
      />
    </label>
  )
}
