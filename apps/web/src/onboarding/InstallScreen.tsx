import { Note } from '../components/ui'
import { t } from '../i18n'
import type { Entry } from './entry'

export type InstallScreenProps = {
  entry: Extract<Entry, { kind: 'install' }>
  /** "추가하지 않고 그냥 볼게요" — EntryGate 가 localStorage 에 저장하고 화면을 다시 정한다. */
  onSkip: () => void
}

/** 자리표시 — Task 7 에서 이 컴포넌트를 실제 화면으로 바꾼다. */
export function InstallScreen({ entry }: InstallScreenProps) {
  return (
    <main data-testid="install-screen" data-screen={entry.screen} className="min-h-screen p-4">
      <Note>{t('home.preparing')}</Note>
    </main>
  )
}
