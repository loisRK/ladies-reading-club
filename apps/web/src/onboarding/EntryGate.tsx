import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Outlet } from 'react-router'
import { InstallBanner } from '../components/InstallBanner'
import { SignOutButton } from '../components/SignOutButton'
import { Button, Note } from '../components/ui'
import { t } from '../i18n'
import { syncMemberOnEnter, watchSession, type SessionInfo } from '../lib/auth'
import { qk, useMe } from '../lib/queries'
import { subscribeLibrary, subscribeMembers } from '../lib/realtime'
import { decideEntry, type Entry } from './entry'
import { detectEnv, readEnvInput, type Env } from './env'
import { InstallScreen } from './InstallScreen'
import { LoginScreen } from './LoginScreen'
import { OnboardingScreen } from './OnboardingScreen'
import { WaitingScreen } from './WaitingScreen'

const SKIPPED_KEY = 'lrc.skippedInstall'

function readSkipped(): boolean {
  try {
    return localStorage.getItem(SKIPPED_KEY) === '1'
  } catch {
    return false
  }
}

/** 앱을 열 때 갈 화면을 정한다. 앱에 들어올 수 있을 때만 하위 라우트(Outlet)를 보여 준다. */
export function EntryGate() {
  const qc = useQueryClient()
  const env = useMemo(() => detectEnv(readEnvInput()), [])
  const [skipped, setSkipped] = useState(readSkipped)
  const [session, setSession] = useState<SessionInfo | null>(null)
  const loggedIn = session?.loggedIn === true
  const me = useMe(loggedIn)

  useEffect(() => watchSession(setSession), [])

  // 로그인 → 로그아웃으로 바뀌면(직접 나가기·세션 만료 모두) 이전 사람의 캐시를 비운다.
  const wasLoggedIn = useRef(false)
  useEffect(() => {
    if (wasLoggedIn.current && !loggedIn) qc.clear()
    wasLoggedIn.current = loggedIn
  }, [loggedIn, qc])

  // 친구가 멤버 상태를 바꾸면(승인 등) 내 화면도 바로 바뀐다.
  useEffect(() => {
    if (!loggedIn) return
    return subscribeMembers(() => {
      void qc.invalidateQueries({ queryKey: qk.me })
      void qc.invalidateQueries({ queryKey: qk.overview })
    })
  }, [loggedIn, qc])

  // 책 표가 바뀌면 책장·책 상세도 바로 바뀐다. 모임에 함께하는 사람만 책을 볼 수 있다.
  const isActive = me.data?.status === 'active'
  useEffect(() => {
    if (!loggedIn || !isActive) return
    return subscribeLibrary(({ bookId }) => {
      // 배송 정보는 책 목록을 다시 받은 뒤에. 동시에 부르면 [받았어요] 직후 보낸 사람 화면에
      // 빈 배송 정보가 먼저 와서 "주소 안 적음"이 잠깐 보인다.
      void qc
        .invalidateQueries({ queryKey: qk.library })
        .catch(() => undefined)
        .then(() => qc.invalidateQueries({ queryKey: ['shippingOf'] }))
      if (bookId !== null) void qc.invalidateQueries({ queryKey: qk.bookEvents(bookId) })
    })
  }, [loggedIn, isActive, qc])

  const hasMember = me.data != null
  useEffect(() => {
    if (!hasMember) return
    syncMemberOnEnter(env.standalone).catch(() => {})
  }, [hasMember, env.standalone])

  const skipInstall = useCallback(() => {
    try {
      localStorage.setItem(SKIPPED_KEY, '1')
    } catch {
      // 저장이 안 돼도 이번 열람에서는 넘어간다.
    }
    setSkipped(true)
  }, [])

  const meLoading = loggedIn && me.isPending && !me.isError
  if (session === null || meLoading) return null
  if (loggedIn && me.isError && me.data === undefined) {
    return (
      <main className="flex min-h-screen flex-col items-start gap-4 p-4">
        <Note>{t('error.unknown')}</Note>
        <Button onClick={() => void me.refetch()}>{t('common.retry')}</Button>
      </main>
    )
  }

  const entry = decideEntry({
    env,
    skippedInstall: skipped,
    loggedIn,
    member: me.data ? { status: me.data.status, onboardedAt: me.data.onboardedAt } : null,
  })

  const screen = renderEntry(entry, env, skipInstall)
  const showBanner = entry.kind !== 'install' && entry.kind !== 'blocked' && entry.installBanner
  return showBanner ? (
    <>
      <InstallBanner />
      {screen}
    </>
  ) : (
    screen
  )
}

function renderEntry(entry: Entry, env: Env, skipInstall: () => void) {
  switch (entry.kind) {
    case 'install':
      return <InstallScreen entry={entry} env={env} onSkip={skipInstall} />
    case 'login':
      return <LoginScreen entry={entry} />
    case 'onboarding':
      return <OnboardingScreen entry={entry} />
    case 'waiting':
      return <WaitingScreen entry={entry} />
    case 'blocked':
      return (
        <main data-testid="blocked-screen" className="flex min-h-screen flex-col items-center justify-center gap-4 p-4">
          <p>{t('entry.blocked')}</p>
          <SignOutButton />
        </main>
      )
    case 'app':
      return <Outlet />
  }
}
