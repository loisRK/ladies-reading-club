import type { JSX } from 'react'
import { t } from '../i18n'
import type { ShelfView } from '../lib/shelfView'
import { CoverViewIcon, SpineViewIcon, StackViewIcon } from './icons'

const OPTIONS: { value: ShelfView; label: 'shelf.view.cover' | 'shelf.view.spine' | 'shelf.view.stack'; Icon: () => JSX.Element }[] = [
  { value: 'cover', label: 'shelf.view.cover', Icon: CoverViewIcon },
  { value: 'spine', label: 'shelf.view.spine', Icon: SpineViewIcon },
  { value: 'stack', label: 'shelf.view.stack', Icon: StackViewIcon },
]

export function ViewToggle({ value, onChange }: { value: ShelfView; onChange: (v: ShelfView) => void }) {
  return (
    <div role="radiogroup" aria-label={t('shelf.view.label')} className="flex rounded-sm bg-indigo p-0.5">
      {OPTIONS.map(({ value: v, label, Icon }) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          aria-label={t(label)}
          onClick={() => onChange(v)}
          className={`flex min-h-11 min-w-11 items-center justify-center rounded-sm ${
            value === v ? 'bg-primary text-on-primary' : 'text-ink-3'
          }`}
        >
          <Icon />
        </button>
      ))}
    </div>
  )
}
