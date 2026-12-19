import { useState } from 'react'
import { Button, Note, Section, inputClass } from '../../components/ui'
import { t, type MessageKey } from '../../i18n'
import { sendEmailCode, signInWithGoogle, signOut, verifyEmailCode } from '../../lib/auth'
import { maskEmail } from '../../lib/report'

type Props = { loggedIn: boolean; email: string | null; disabled: boolean }

export function AuthSection({ loggedIn, email, disabled }: Props) {
  const [address, setAddress] = useState('')
  const [code, setCode] = useState('')
  const [codeSent, setCodeSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<MessageKey | null>(null)

  async function run(action: () => Promise<void>, failKey: MessageKey) {
    setBusy(true)
    setNote(null)
    try {
      await action()
    } catch {
      setNote(failKey)
    } finally {
      setBusy(false)
    }
  }

  const onSend = () =>
    run(async () => {
      await sendEmailCode(address.trim())
      setCodeSent(true)
      setNote('check.auth.codeSent')
    }, 'check.auth.sendFailed')

  const onVerify = () =>
    run(async () => {
      const result = await verifyEmailCode(address.trim(), code.trim())
      if (result === 'wrong_or_expired') {
        setCode('')
        setNote('check.auth.codeWrong')
      }
    }, 'check.common.failed')

  if (loggedIn) {
    return (
      <Section title={t('check.auth.title')}>
        <p>{t('check.auth.loggedIn', { email: email ? maskEmail(email) : '-' })}</p>
        <Button onClick={() => void run(signOut, 'check.common.failed')} disabled={busy}>
          {t('check.auth.signOut')}
        </Button>
        {note && <Note>{t(note)}</Note>}
      </Section>
    )
  }

  const off = disabled || busy
  return (
    <Section title={t('check.auth.title')}>
      <p className="text-ink-2">{t('check.auth.loggedOut')}</p>
      <Button onClick={() => void run(() => signInWithGoogle('/check'), 'check.auth.googleFailed')} disabled={off}>
        {t('check.auth.google')}
      </Button>
      <label className="flex flex-col gap-1 text-sm">
        {t('check.auth.emailLabel')}
        <input
          type="email"
          autoComplete="email"
          className={inputClass}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          disabled={disabled}
        />
      </label>
      <Button onClick={() => void onSend()} disabled={off || address.trim() === ''}>
        {t('check.auth.sendCode')}
      </Button>
      {codeSent && (
        <>
          <label className="flex flex-col gap-1 text-sm">
            {t('check.auth.codeLabel')}
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              className={inputClass}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
          <Button onClick={() => void onVerify()} disabled={busy || code.trim() === ''}>
            {t('check.auth.verify')}
          </Button>
        </>
      )}
      {note && <Note>{t(note)}</Note>}
    </Section>
  )
}
