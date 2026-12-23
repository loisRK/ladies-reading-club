import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Me } from '../lib/members'
import { t } from '../i18n'
import { UA } from './ua-fixtures'
import type { EnvInput } from './env'

const h = vi.hoisted(() => ({
  envInput: null as EnvInput | null,
  session: { loggedIn: false, email: null as string | null },
  me: { data: null as Me | null | undefined, isPending: false, isError: false, refetch: vi.fn() },
  onChange: null as null | (() => void),
  onLibrary: null as null | ((c: { table: string; bookId: number | null }) => void),
  libSubscribed: vi.fn(),
  libUnsubscribe: vi.fn(),
  emit: null as null | ((s: { loggedIn: boolean; email: string | null }) => void),
  unsubscribe: vi.fn(),
  signOut: vi.fn(),
  sync: vi.fn(),
}))

vi.mock('./env', async (orig) => ({
  ...(await orig<typeof import('./env')>()),
  readEnvInput: () => h.envInput,
}))
vi.mock('../lib/auth', () => ({
  watchSession: (cb: (s: typeof h.session) => void) => {
    h.emit = cb
    cb(h.session)
    return () => {}
  },
  syncMemberOnEnter: h.sync,
  signOut: h.signOut,
}))
vi.mock('../lib/queries', () => ({
  qk: {
    me: ['me'],
    shipping: ['shipping'],
    overview: ['overview'],
    library: ['library'],
    bookEvents: (id: number) => ['bookEvents', id],
  },
  useMe: () => h.me,
  useMyShipping: () => ({ data: null, isPending: false, isError: false, refetch: vi.fn() }),
}))
vi.mock('../lib/realtime', () => ({
  subscribeMembers: (cb: () => void) => {
    h.onChange = cb
    return h.unsubscribe
  },
  subscribeLibrary: (cb: (c: { table: string; bookId: number | null }) => void) => {
    h.onLibrary = cb
    h.libSubscribed()
    return h.libUnsubscribe
  },
}))

const { EntryGate } = await import('./EntryGate')

const standalone = (ua: string): EnvInput => ({
  userAgent: ua,
  standalone: true,
  maxTouchPoints: 5,
  hasPushManager: true,
  hasNotification: true,
})
const member = (over: Partial<Me> = {}): Me => ({
  id: 'u1',
  displayName: '보리',
  role: 'member',
  status: 'active',
  onboardedAt: '2026-12-20T00:00:00Z',
  pushTestedAt: null,
  ...over,
})

function renderGate(client = new QueryClient()) {
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Routes>
          <Route element={<EntryGate />}>
            <Route path="/" element={<div data-testid="app-outlet" />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return client
}

beforeEach(() => {
  localStorage.clear()
  h.envInput = standalone(UA.iosSafari17)
  h.session = { loggedIn: false, email: null }
  h.me = { data: null, isPending: false, isError: false, refetch: vi.fn() }
  h.onChange = null
  h.onLibrary = null
  h.libSubscribed.mockReset()
  h.libUnsubscribe.mockReset()
  h.unsubscribe.mockReset()
  h.signOut.mockReset().mockResolvedValue(undefined)
  h.sync.mockReset().mockResolvedValue(undefined)
})

describe('EntryGate', () => {
  it('홈 화면에 추가 전(iOS Safari)이면 설치 안내', () => {
    h.envInput = { ...standalone(UA.iosSafari17), standalone: false }
    renderGate()
    expect(screen.getByTestId('install-screen')).toBeInTheDocument()
  })

  it('설치 안내 건너뛰기를 저장해 두었으면 로그인 화면', () => {
    h.envInput = { ...standalone(UA.iosSafari17), standalone: false }
    localStorage.setItem('lrc.skippedInstall', '1')
    renderGate()
    expect(screen.getByTestId('login-screen')).toBeInTheDocument()
  })

  it('홈 화면에 추가하지 않고 건너뛴 채 로그인 화면이면 맨 위에 안내 배너', () => {
    h.envInput = { ...standalone(UA.iosSafari17), standalone: false }
    localStorage.setItem('lrc.skippedInstall', '1')
    renderGate()
    expect(screen.getByText(t('install.banner'))).toBeInTheDocument()
  })

  it('홈 화면 앱으로 열었으면 배너가 없다', () => {
    renderGate()
    expect(screen.queryByText(t('install.banner'))).toBeNull()
  })

  it('설치 안내 화면에서 "그냥 볼게요" 를 누르면 저장하고 로그인 화면으로 간다', () => {
    h.envInput = { ...standalone(UA.iosSafari17), standalone: false }
    renderGate()
    fireEvent.click(screen.getByRole('button', { name: t('install.b.skip') }))
    expect(localStorage.getItem('lrc.skippedInstall')).toBe('1')
    expect(screen.getByTestId('login-screen')).toBeInTheDocument()
  })

  it('로그인 전이면 로그인 화면', () => {
    renderGate()
    expect(screen.getByTestId('login-screen')).toBeInTheDocument()
  })

  it('로그인했고 내 정보를 불러오는 중이면 아무 화면도 고르지 않는다', () => {
    h.session = { loggedIn: true, email: 'a@b.c' }
    h.me = { data: undefined, isPending: true, isError: false, refetch: vi.fn() }
    renderGate()
    expect(screen.queryByTestId('login-screen')).not.toBeInTheDocument()
    expect(screen.queryByTestId('onboarding-screen')).not.toBeInTheDocument()
    expect(screen.queryByTestId('app-outlet')).not.toBeInTheDocument()
  })

  it('내 정보가 없으면(null) 온보딩', () => {
    h.session = { loggedIn: true, email: 'a@b.c' }
    renderGate()
    expect(screen.getByTestId('onboarding-screen')).toBeInTheDocument()
  })

  it('승인 대기 중 + 온보딩 전이면 온보딩', () => {
    h.session = { loggedIn: true, email: 'a@b.c' }
    h.me = { data: member({ status: 'pending', onboardedAt: null }), isPending: false, isError: false, refetch: vi.fn() }
    renderGate()
    expect(screen.getByTestId('onboarding-screen')).toBeInTheDocument()
  })

  it('승인 대기 중 + 온보딩 끝이면 기다림 화면', () => {
    h.session = { loggedIn: true, email: 'a@b.c' }
    h.me = { data: member({ status: 'pending' }), isPending: false, isError: false, refetch: vi.fn() }
    renderGate()
    expect(screen.getByTestId('waiting-screen')).toBeInTheDocument()
  })

  it('removed 면 한 줄 안내 + 로그아웃', () => {
    h.session = { loggedIn: true, email: 'a@b.c' }
    h.me = { data: member({ status: 'removed' }), isPending: false, isError: false, refetch: vi.fn() }
    renderGate()
    expect(screen.getByText(t('entry.blocked'))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t('entry.signOut') }))
    expect(h.signOut).toHaveBeenCalled()
  })

  it('active 면 Outlet 을 보여 주고 진입 동기화를 한 번 한다', () => {
    h.session = { loggedIn: true, email: 'a@b.c' }
    h.me = { data: member(), isPending: false, isError: false, refetch: vi.fn() }
    renderGate()
    expect(screen.getByTestId('app-outlet')).toBeInTheDocument()
    expect(h.sync).toHaveBeenCalledWith(true)
  })

  it('처음부터 내 정보를 못 불러오면 오류 문구와 다시 해 보기 버튼', () => {
    h.session = { loggedIn: true, email: 'a@b.c' }
    const refetch = vi.fn()
    h.me = { data: undefined, isPending: false, isError: true, refetch }
    renderGate()
    expect(screen.getByText(t('error.unknown'))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t('common.retry') }))
    expect(refetch).toHaveBeenCalled()
  })

  it('이미 불러온 뒤 다시 가져오기가 실패해도 앱 화면을 유지한다', () => {
    h.session = { loggedIn: true, email: 'a@b.c' }
    h.me = { data: member(), isPending: false, isError: true, refetch: vi.fn() }
    renderGate()
    expect(screen.getByTestId('app-outlet')).toBeInTheDocument()
    expect(screen.queryByText(t('error.unknown'))).not.toBeInTheDocument()
  })

  it('members 변경이 오면 me·overview 쿼리를 무효화하고, 떠날 때 구독을 푼다', () => {
    h.session = { loggedIn: true, email: 'a@b.c' }
    h.me = { data: member(), isPending: false, isError: false, refetch: vi.fn() }
    const client = new QueryClient()
    const spy = vi.spyOn(client, 'invalidateQueries')
    const { unmount } = render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <Routes>
            <Route element={<EntryGate />}>
              <Route path="/" element={<div />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    h.onChange?.()
    expect(spy).toHaveBeenCalledWith({ queryKey: ['me'] })
    expect(spy).toHaveBeenCalledWith({ queryKey: ['overview'] })
    unmount()
    expect(h.unsubscribe).toHaveBeenCalled()
  })

  it('active 멤버면 책 표 변경에 library 와 그 책의 기록을 무효화하고, 떠날 때 구독을 푼다', () => {
    h.session = { loggedIn: true, email: 'a@b.c' }
    h.me = { data: member(), isPending: false, isError: false, refetch: vi.fn() }
    const client = new QueryClient()
    const spy = vi.spyOn(client, 'invalidateQueries')
    const { unmount } = render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <Routes>
            <Route element={<EntryGate />}>
              <Route path="/" element={<div />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    h.onLibrary?.({ table: 'events', bookId: 3 })
    expect(spy).toHaveBeenCalledWith({ queryKey: ['library'] })
    expect(spy).toHaveBeenCalledWith({ queryKey: ['bookEvents', 3] })
    unmount()
    expect(h.libUnsubscribe).toHaveBeenCalled()
  })

  it('receive-flash: 배송 정보는 책 목록을 다시 받은 뒤에만 다시 부른다 (먼저 오면 "주소 안 적음"이 잠깐 보임)', async () => {
    h.session = { loggedIn: true, email: 'a@b.c' }
    h.me = { data: member(), isPending: false, isError: false, refetch: vi.fn() }
    const client = new QueryClient()
    let finishLibrary: () => void = () => {}
    const spy = vi.spyOn(client, 'invalidateQueries').mockImplementation((f) => {
      const key = (f as { queryKey?: unknown[] } | undefined)?.queryKey?.[0]
      return key === 'library' ? new Promise<void>((r) => (finishLibrary = r)) : Promise.resolve()
    })
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <Routes>
            <Route element={<EntryGate />}>
              <Route path="/" element={<div />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    h.onLibrary?.({ table: 'books', bookId: null })
    expect(spy).toHaveBeenCalledWith({ queryKey: ['library'] })
    expect(spy).not.toHaveBeenCalledWith({ queryKey: ['shippingOf'] })
    finishLibrary()
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: ['shippingOf'] }))
  })

  it('로그인 전이거나 active 가 아니면 책 표를 구독하지 않는다', () => {
    renderGate()
    h.session = { loggedIn: true, email: 'a@b.c' }
    h.me = { data: member({ status: 'pending' }), isPending: false, isError: false, refetch: vi.fn() }
    renderGate()
    expect(h.libSubscribed).not.toHaveBeenCalled()
  })

  it('로그인 상태에서 로그아웃(만료 포함)으로 바뀌면 캐시를 모두 비운다', () => {
    h.session = { loggedIn: true, email: 'a@b.c' }
    h.me = { data: member(), isPending: false, isError: false, refetch: vi.fn() }
    const client = new QueryClient()
    const clear = vi.spyOn(client, 'clear')
    renderGate(client)
    expect(clear).not.toHaveBeenCalled()
    act(() => h.emit?.({ loggedIn: false, email: null }))
    expect(clear).toHaveBeenCalledTimes(1)
  })

  it('처음부터 로그아웃 상태면 캐시를 비우지 않는다', () => {
    const client = new QueryClient()
    const clear = vi.spyOn(client, 'clear')
    renderGate(client)
    expect(clear).not.toHaveBeenCalled()
  })
})
