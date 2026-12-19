import { useState } from 'react'
import { Button, Note, inputClass } from '../components/ui'
import { t, type MessageKey } from '../i18n'
import { sendEmailCode, signInWithGoogle, verifyEmailCode } from '../lib/auth'

/** 화면 C ①② 환영 + 로그인. 이메일은 링크가 아니라 6자리 코드 방식(링크는 홈 화면 앱으로 돌아오지 못한다). */
export function ScreenWelcomeLogin() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [showEmail, setShowEmail] = useState(false)
  const [codeSent, setCodeSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<MessageKey | null>(null)

  async function run(action: () => Promise<MessageKey | null>, failKey: MessageKey) {
    setBusy(true)
    setNote(null)
    try {
      setNote(await action())
    } catch {
      setNote(failKey)
    } finally {
      setBusy(false)
    }
  }

  const onGoogle = () =>
    run(async () => {
      await signInWithGoogle('/')
      return null
    }, 'login.googleFailed')

  const onSend = () =>
    run(async () => {
      await sendEmailCode(email.trim())
      setCodeSent(true)
      return 'login.codeSent'
    }, 'login.sendFailed')

  const onVerify = () =>
    run(async () => {
      const result = await verifyEmailCode(email.trim(), code)
      if (result === 'wrong_or_expired') {
        setCode('')
        return 'login.codeWrong'
      }
      return null
    }, 'login.failed')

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

      {!showEmail ? (
        <button type="button" className="min-h-11 text-sm text-ink-2 underline" onClick={() => setShowEmail(true)}>
          {t('login.emailToggle')}
        </button>
      ) : (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm">
            {t('login.emailLabel')}
            <input
              type="email"
              autoComplete="email"
              className={inputClass}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <Button onClick={() => void onSend()} disabled={busy || email.trim() === ''}>
            {t('login.sendCode')}
          </Button>
          {codeSent && (
            <>
              <label className="flex flex-col gap-1 text-sm">
                {t('login.codeLabel')}
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  className={inputClass}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              </label>
              <Button onClick={() => void onVerify()} disabled={busy || code.length !== 6}>
                {t('login.verify')}
              </Button>
            </>
          )}
        </div>
      )}
      {note && <Note>{t(note)}</Note>}
    </main>
  )
}
