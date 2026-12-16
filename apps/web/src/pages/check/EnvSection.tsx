import { Section } from '../../components/ui'
import { t, type MessageKey } from '../../i18n'
import type { CheckState } from '../../lib/report'

type Props = Pick<CheckState, 'env' | 'screen' | 'userAgent' | 'permission'> & { displayMode: string }

const yn = (v: boolean) => t(v ? 'check.common.yes' : 'check.common.no')

/** 감지 결과 줄. Lois 용이라 기술 값을 그대로 보여 준다 (spec 5.1). */
export function EnvSection({ env, screen, userAgent, permission, displayMode }: Props) {
  const ios = env.iosVersion ? `${env.iosVersion.major}.${env.iosVersion.minor}` : '-'
  const rows: [MessageKey, string, string?][] = [
    ['check.env.screen', screen.screen, 'env-screen'],
    ['check.env.oldIos', yn(screen.oldIos)],
    ['check.env.platform', env.platform],
    ['check.env.iosVersion', ios],
    ['check.env.browser', env.browser],
    ['check.env.inApp', env.inApp ?? '-'],
    ['check.env.displayMode', displayMode],
    ['check.env.pushCapable', yn(env.pushCapable)],
    ['check.env.permission', permission],
  ]
  return (
    <Section title={t('check.env.title')}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {rows.map(([label, value, testId]) => (
          <div key={label} className="contents">
            <dt className="text-ink-2">{t(label)}</dt>
            <dd className="font-num" data-testid={testId}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-ink-3">{t('check.env.userAgent')}</p>
      <p className="break-all font-num text-xs text-ink-2">{userAgent}</p>
    </Section>
  )
}
