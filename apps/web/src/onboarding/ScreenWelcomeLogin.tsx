import { useState } from 'react'
import { Note } from '../components/ui'
import { t, type MessageKey } from '../i18n'
import { signInWithGoogle } from '../lib/auth'
import { AppIcon, BigTitle, ProgressDots, TOTAL_STEPS } from './ui'

const POINTS = [
  ['👀', 'welcome.point1'],
  ['👆', 'welcome.point2'],
  ['🔔', 'welcome.point3'],
] as const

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
    // 작은 아이폰(SE)에서도 스크롤 없이 Google 버튼까지 한 화면에. 그래도 넘치면 버튼은 아래에 붙어 있다.
    <main data-testid="login-screen" className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-5 pt-5">
      <ProgressDots n={1} total={TOTAL_STEPS} />
      <AppIcon small />
      <BigTitle size="lg">{t('welcome.title')}</BigTitle>
      <ul className="flex flex-col gap-2">
        {POINTS.map(([emoji, key]) => (
          <li key={key} className="flex items-center gap-3 rounded-lg bg-indigo px-4 py-3 text-[15px] font-bold">
            <span aria-hidden="true" className="text-2xl">{emoji}</span>
            {t(key)}
          </li>
        ))}
      </ul>
      <div data-testid="login-cta" className="sticky bottom-0 -mx-5 mt-auto flex flex-col gap-2 bg-canvas px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => void onGoogle()}
          disabled={busy}
          className="flex min-h-12 items-center justify-center gap-2.5 rounded-pill bg-ink px-4 font-bold text-ink-dark disabled:opacity-40"
        >
          <img src="/google-g.svg" alt="" aria-hidden="true" className="size-5" />
          {t('login.google')}
        </button>
        {note && <Note>{t(note)}</Note>}
      </div>
    </main>
  )
}
