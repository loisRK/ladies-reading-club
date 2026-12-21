import { useState } from 'react'
import { Button, Note } from '../components/ui'
import { t, type MessageKey } from '../i18n'
import { signInWithGoogle } from '../lib/auth'

/**
 * 화면 C ①② 환영 + 로그인. 구글 로그인만 둔다 (2026-12-21 Lois 결정).
 * 이메일 6자리 코드는 기본 메일 템플릿에 코드가 없고(커스텀 SMTP 없이는 템플릿 편집 불가),
 * 링크는 홈 화면 앱으로 돌아오지 못해 숨겼다. 되살릴 땐 lib/auth 의 sendEmailCode·verifyEmailCode 와
 * i18n login.email*·login.code* 키를 그대로 쓰면 된다.
 */
export function ScreenWelcomeLogin() {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<MessageKey | null>(null)

  async function onGoogle() {
    setBusy(true)
    setNote(null)
    try {
      await signInWithGoogle('/')
    } catch {
      setNote('login.googleFailed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main data-testid="login-screen" className="mx-auto flex min-h-screen max-w-md flex-col gap-6 p-4">
      <h1 className="text-2xl font-bold">{t('welcome.title')}</h1>
      <ul className="flex flex-col gap-2 text-ink-2">
        <li>{t('welcome.point1')}</li>
        <li>{t('welcome.point2')}</li>
        <li>{t('welcome.point3')}</li>
      </ul>
      <Button onClick={() => void onGoogle()} disabled={busy}>
        {t('login.google')}
      </Button>
      {note && <Note>{t(note)}</Note>}
    </main>
  )
}
