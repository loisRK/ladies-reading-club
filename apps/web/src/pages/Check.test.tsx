import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '../i18n'
import { UA } from '../onboarding/ua-fixtures'
import { callFunction } from '../lib/functions'
import { verifyEmailCode, watchSession } from '../lib/auth'
import { enablePush, sendTestPush, setBadge } from '../lib/push'
import { Check } from './Check'

const config = vi.hoisted(() => ({ missingConfig: [] as string[] }))
vi.mock('../lib/supabase', () => config)
vi.mock('../lib/functions', () => ({ callFunction: vi.fn() }))
vi.mock('../lib/auth', () => ({
  watchSession: vi.fn(),
  signInWithGoogle: vi.fn(),
  sendEmailCode: vi.fn().mockResolvedValue(undefined),
  verifyEmailCode: vi.fn(),
  signOut: vi.fn(),
  syncMemberOnEnter: vi.fn().mockResolvedValue(undefined),
  markPushReceived: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../lib/push', () => ({
  enablePush: vi.fn(),
  sendTestPush: vi.fn(),
  setBadge: vi.fn(),
}))

function loggedIn(value: boolean) {
  vi.mocked(watchSession).mockImplementation((cb) => {
    cb({ loggedIn: value, email: value ? 'bori@example.com' : null })
    return () => {}
  })
}

const enableButton = () => screen.getByRole('button', { name: t('check.push.enable') })

beforeEach(() => {
  window.history.pushState({}, '', '/check')
  loggedIn(false)
})

afterEach(() => {
  config.missingConfig.length = 0
  vi.clearAllMocks()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('점검 페이지', () => {
  it('check-page testid 를 유지한다', () => {
    render(<Check />)
    expect(screen.getByTestId('check-page')).toBeInTheDocument()
  })

  it('로그아웃 상태면 [알림 켜기] 가 꺼져 있고 먼저 로그인 안내가 보인다', () => {
    render(<Check />)
    expect(enableButton()).toBeDisabled()
    expect(screen.getByText(t('check.push.needsLogin'))).toBeInTheDocument()
  })

  it('권한이 denied 면 requestPermission 을 부르지 않고 설정 안내를 보인다', async () => {
    loggedIn(true)
    const requestPermission = vi.fn()
    vi.stubGlobal('Notification', { permission: 'denied', requestPermission })
    render(<Check />)
    fireEvent.click(enableButton())
    expect(await screen.findByText(t('check.push.deniedHelp'))).toBeInTheDocument()
    expect(requestPermission).not.toHaveBeenCalled()
    expect(enablePush).not.toHaveBeenCalled()
  })

  it('허용 팝업을 닫았으면 설정 안내 대신 다시 눌러 달라는 문구를 보인다', async () => {
    loggedIn(true)
    vi.stubGlobal('Notification', { permission: 'default', requestPermission: vi.fn() })
    vi.mocked(enablePush).mockResolvedValue('dismissed')
    render(<Check />)
    fireEvent.click(enableButton())
    expect(await screen.findByText(t('check.push.dismissedHelp'))).toBeInTheDocument()
    expect(screen.queryByText(t('check.push.deniedHelp'))).toBeNull()
  })

  it('코드가 틀리면 안내를 보이고 입력칸을 비워 다시 넣게 한다', async () => {
    vi.mocked(verifyEmailCode).mockResolvedValue('wrong_or_expired')
    render(<Check />)
    fireEvent.change(screen.getByLabelText(t('check.auth.emailLabel')), {
      target: { value: 'momo@example.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: t('check.auth.sendCode') }))
    const code = await screen.findByLabelText(t('check.auth.codeLabel'))
    fireEvent.change(code, { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: t('check.auth.verify') }))
    expect(await screen.findByText(t('check.auth.codeWrong'))).toBeInTheDocument()
    expect(verifyEmailCode).toHaveBeenCalledWith('momo@example.com', '123456')
    expect(screen.getByLabelText(t('check.auth.codeLabel'))).toHaveValue('')
    expect(screen.getByLabelText(t('check.auth.codeLabel'))).toBeEnabled()
  })

  it('보낸 기기가 0개면 먼저 알림을 켜 달라고 한다', async () => {
    loggedIn(true)
    vi.mocked(sendTestPush).mockResolvedValue({ sent: 0, removed: 0, failed: 0 })
    render(<Check />)
    fireEvent.click(screen.getByRole('button', { name: t('check.push.sendNow') }))
    expect(await screen.findByText(t('check.push.noDevice'))).toBeInTheDocument()
    expect(sendTestPush).toHaveBeenCalledWith(0)
  })

  it('setAppBadge 가 없으면 배지 버튼이 꺼져 있고 안내가 보인다', () => {
    render(<Check />)
    const badge = screen.getByRole('button', { name: t('check.badge.set3') })
    expect(badge).toBeDisabled()
    expect(screen.getByText(t('check.badge.unsupported'))).toBeInTheDocument()
    expect(() => fireEvent.click(badge)).not.toThrow()
    expect(setBadge).not.toHaveBeenCalled()
  })

  it('책 검색 결과가 비면 empty, 502 면 unavailable', async () => {
    loggedIn(true)
    vi.mocked(callFunction).mockResolvedValueOnce({ ok: true, data: { normalized: [], raw: {} } })
    render(<Check />)
    const input = screen.getByLabelText(t('check.book.queryLabel'))
    const search = screen.getByRole('button', { name: t('check.book.search') })
    fireEvent.change(input, { target: { value: '없는책' } })
    fireEvent.click(search)
    expect(await screen.findByText(t('check.book.empty'))).toBeInTheDocument()
    expect(callFunction).toHaveBeenCalledWith('book-search', { mode: 'search', query: '없는책' })

    vi.mocked(callFunction).mockResolvedValueOnce({ ok: false, status: 502, code: 'upstream' })
    fireEvent.click(search)
    expect(await screen.findByText(t('check.book.unavailable'))).toBeInTheDocument()
  })

  it('책 검색 키가 없으면(500 server_misconfigured) 준비 안 됨 안내', async () => {
    loggedIn(true)
    vi.mocked(callFunction).mockResolvedValueOnce({
      ok: false,
      status: 500,
      code: 'server_misconfigured',
    })
    render(<Check />)
    fireEvent.change(screen.getByLabelText(t('check.book.queryLabel')), {
      target: { value: '소년이 온다' },
    })
    fireEvent.click(screen.getByRole('button', { name: t('check.book.search') }))
    expect(await screen.findByText(t('check.book.notReady'))).toBeInTheDocument()
  })

  it('인스타 UA 면 감지 결과에 보낼 화면 A 가 보인다', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(UA.iosInstagram)
    render(<Check />)
    expect(screen.getByTestId('env-screen')).toHaveTextContent(/^A$/)
  })

  it('offline 이벤트가 오면 오프라인 배너를 보인다', async () => {
    render(<Check />)
    expect(screen.queryByText(t('common.offline'))).not.toBeInTheDocument()
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    await waitFor(() => expect(screen.getByText(t('common.offline'))).toBeInTheDocument())
  })

  it('VAPID 키만 없으면 [알림 켜기]만 꺼지고 로그인·테스트 알림·책 검색은 쓸 수 있다', () => {
    config.missingConfig.push('VITE_VAPID_PUBLIC_KEY')
    loggedIn(true)
    render(<Check />)
    expect(screen.getByText(t('check.config.missing', { names: 'VITE_VAPID_PUBLIC_KEY' }))).toBeInTheDocument()
    expect(enableButton()).toBeDisabled()
    expect(screen.getByRole('button', { name: t('check.push.sendNow') })).toBeEnabled()
    expect(screen.getByRole('button', { name: t('check.auth.signOut') })).toBeEnabled()
    expect(screen.getByLabelText(t('check.book.queryLabel'))).toBeEnabled()
  })

  it('URL·anon 키가 없으면 로그인·알림·책 검색이 모두 꺼진다', () => {
    config.missingConfig.push('VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY')
    render(<Check />)
    expect(screen.getByRole('button', { name: t('check.auth.google') })).toBeDisabled()
    expect(screen.getByLabelText(t('check.auth.emailLabel'))).toBeDisabled()
    expect(enableButton()).toBeDisabled()
    expect(screen.getByLabelText(t('check.book.queryLabel'))).toBeDisabled()
  })
})
