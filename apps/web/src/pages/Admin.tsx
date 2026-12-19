import { Note } from '../components/ui'
import { t } from '../i18n'

/** 자리표시 — Task 9 에서 이 컴포넌트를 실제 화면으로 바꾼다. */
export function Admin() {
  return (
    <main data-testid="admin-page" className="min-h-screen p-4">
      <Note>{t('home.preparing')}</Note>
    </main>
  )
}
