import { t } from '../i18n'
import { withSubject } from '../i18n/particle'

const chipClass = (on: boolean) =>
  `flex min-h-11 cursor-pointer items-center rounded-pill px-4 text-sm font-bold ${on ? 'bg-ink text-ink-dark' : 'bg-indigo text-ink-2'}`

export type HolderValue = { holder: string; done: boolean }

/**
 * 지금 가진 사람 고르기 (등록·정보 수정 공용). 주인 칩은 내가 주인이면 '나'.
 * askDone 이 true 이면 고른 사람이 다 읽었는지 묻는다.
 */
export function HolderPicker({
  members,
  meId,
  value,
  onChange,
  askDone,
}: {
  members: { id: string; name: string }[]
  meId: string | null
  value: HolderValue
  onChange: (v: HolderValue) => void
  askDone: boolean
}) {
  const label = (m: { id: string; name: string }) => (m.id === meId ? t('register.ownerMe') : m.name)
  const holderName = members.find((m) => m.id === value.holder)?.name ?? ''
  return (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" aria-label={t('holder.label')} className="flex flex-col gap-2">
        <span className="text-sm text-ink-2">{t('holder.label')}</span>
        <div className="flex flex-wrap gap-2">
          {members.map((m) => {
            const on = m.id === value.holder
            return (
              <label key={m.id} className={chipClass(on)}>
                <input
                  className="sr-only"
                  type="radio"
                  name="holder"
                  checked={on}
                  onChange={() => onChange({ holder: m.id, done: value.done })}
                  aria-label={label(m)}
                />
                {label(m)}
              </label>
            )
          })}
        </div>
      </div>
      {askDone && (
        <div role="radiogroup" aria-label={t('holder.doneLabel', { name: holderName, nameSubj: withSubject(holderName) })} className="flex flex-col gap-2">
          <span className="text-sm text-ink-2">{t('holder.doneLabel', { name: holderName, nameSubj: withSubject(holderName) })}</span>
          <div className="flex flex-wrap gap-2">
            {([true, false] as const).map((d) => (
              <label key={String(d)} className={chipClass(value.done === d)}>
                <input
                  className="sr-only"
                  type="radio"
                  name="holderDone"
                  checked={value.done === d}
                  onChange={() => onChange({ holder: value.holder, done: d })}
                  aria-label={t(d ? 'holder.done' : 'holder.reading')}
                />
                {t(d ? 'holder.done' : 'holder.reading')}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
