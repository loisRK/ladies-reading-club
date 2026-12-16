import type { ButtonHTMLAttributes, ReactNode } from 'react'

/** 터치 영역 44px 이상(min-h-11). 색은 tokens 만. */
export function Button({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`min-h-11 rounded-pill bg-primary px-4 text-on-primary disabled:opacity-40 ${className}`}
      {...props}
    />
  )
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg bg-indigo p-4">
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </section>
  )
}

/** 안내 한 줄. role=status 로 화면 읽기 프로그램에도 알린다. */
export function Note({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="text-sm text-ink-2">
      {children}
    </p>
  )
}

export const inputClass =
  'min-h-11 w-full rounded-sm border border-line bg-canvas px-3 text-ink placeholder:text-ink-3'
