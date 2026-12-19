import { Note } from '../components/ui'
import { t } from '../i18n'
import type { Entry } from './entry'

export type WaitingScreenProps = { entry: Extract<Entry, { kind: 'waiting' }> }

/** 자리표시 — Task 8 에서 이 컴포넌트를 실제 화면으로 바꾼다. */
export function WaitingScreen({ entry }: WaitingScreenProps) {
  return (
    <main data-testid="waiting-screen" data-entry={entry.kind} className="min-h-screen p-4">
      <Note>{t('home.preparing')}</Note>
    </main>
  )
}
