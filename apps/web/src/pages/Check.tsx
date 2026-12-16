import { useEffect, useState } from 'react'
import { OfflineBanner } from '../components/OfflineBanner'
import { Button, Note } from '../components/ui'
import { t } from '../i18n'
import { syncMemberOnEnter, watchSession, type SessionInfo } from '../lib/auth'
import { type PushCounts } from '../lib/push'
import { formatCheckReport, type CheckState } from '../lib/report'
import { missingConfig } from '../lib/supabase'
import { detectEnv, onboardingScreen, readEnvInput } from '../onboarding/env'
import { AuthSection } from './check/AuthSection'
import { BookSection } from './check/BookSection'
import { EnvSection } from './check/EnvSection'
import { PushSection } from './check/PushSection'
import { SafariSection } from './check/SafariSection'

function readPermission(): CheckState['permission'] {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
}

function readDisplayMode(): string {
  return window.matchMedia('(display-mode: standalone)').matches ? 'standalone' : 'browser'
}

/** 0단계 점검 페이지. 어디에도 링크하지 않는다. 순서: 환경 → 로그인 → 알림·배지 → Safari → 책 검색 */
export function Check() {
  const [input] = useState(readEnvInput)
  const [env] = useState(() => detectEnv(input))
  const [displayMode] = useState(readDisplayMode)
  const [permission, setPermission] = useState(readPermission)
  const [session, setSession] = useState<SessionInfo>({ loggedIn: false, email: null })
  const [lastPush, setLastPush] = useState<PushCounts>()
  const [lastSearch, setLastSearch] = useState<CheckState['lastSearch']>()
  const [copied, setCopied] = useState<string | null>(null)
  // URL·anon 키가 없으면 supabase 가 null → 로그인·알림·책 검색 모두 끔. VAPID 키만 없으면 [알림 켜기]만 끔.
  const clientOff = missingConfig.some((name) => name !== 'VITE_VAPID_PUBLIC_KEY')
  const vapidOff = missingConfig.includes('VITE_VAPID_PUBLIC_KEY')
  const screen = onboardingScreen(env)

  useEffect(() => watchSession(setSession), [])

  useEffect(() => {
    if (!session.loggedIn) return
    syncMemberOnEnter(env.standalone).catch((e: unknown) => console.warn('members sync failed', e))
  }, [session.loggedIn, env.standalone])

  async function onCopyReport() {
    const report = formatCheckReport({
      env,
      screen,
      userAgent: input.userAgent,
      permission,
      loggedIn: session.loggedIn,
      lastPush,
      lastSearch,
    })
    try {
      await navigator.clipboard.writeText(report)
      setCopied(t('check.report.copied'))
    } catch {
      setCopied(t('check.common.failed'))
    }
  }

  return (
    <div data-testid="check-page" className="min-h-screen">
      <OfflineBanner />
      <main className="mx-auto flex max-w-md flex-col gap-4 p-4">
        <h1 className="text-2xl font-bold">{t('check.title')}</h1>
        {missingConfig.length > 0 && <Note>{t('check.config.missing', { names: missingConfig.join(', ') })}</Note>}
        <EnvSection env={env} screen={screen} userAgent={input.userAgent} permission={permission} displayMode={displayMode} />
        <AuthSection loggedIn={session.loggedIn} email={session.email} disabled={clientOff} />
        <PushSection
          loggedIn={session.loggedIn}
          disabled={clientOff}
          enableDisabled={vapidOff}
          pushCapable={env.pushCapable}
          oldIos={screen.oldIos}
          onPushed={setLastPush}
          onPermissionChange={() => setPermission(readPermission())}
        />
        <SafariSection />
        <BookSection loggedIn={session.loggedIn} disabled={clientOff} onSearched={setLastSearch} />
        <Button onClick={() => void onCopyReport()}>{t('check.report.copy')}</Button>
        {copied && <Note>{copied}</Note>}
      </main>
    </div>
  )
}
