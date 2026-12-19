import { Note } from '../components/ui'
import { t } from '../i18n'
import type { Entry } from './entry'

export type OnboardingScreenProps = { entry: Extract<Entry, { kind: 'onboarding' }> }

/** 자리표시 — Task 8 에서 이 컴포넌트를 실제 화면으로 바꾼다. */
export function OnboardingScreen({ entry }: OnboardingScreenProps) {
  return (
    <main data-testid="onboarding-screen" data-entry={entry.kind} className="min-h-screen p-4">
      <Note>{t('home.preparing')}</Note>
    </main>
  )
}
