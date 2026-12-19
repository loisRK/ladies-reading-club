import { render, screen, waitFor } from '@testing-library/react'
import { Outlet } from 'react-router'
import { vi } from 'vitest'
import { App } from './App'
import { t } from './i18n'

// 게이트는 EntryGate.test.tsx 에서 따로 시험한다. 여기서는 라우트만 본다.
vi.mock('./onboarding/EntryGate', () => ({ EntryGate: () => <Outlet /> }))

describe('App 라우팅', () => {
  it('/ 에서는 앱 이름 제목을 보여준다', () => {
    window.history.pushState({}, '', '/')
    render(<App />)
    expect(screen.getByRole('heading', { name: t('app.name') })).toBeInTheDocument()
    expect(t('app.name', undefined, 'ko')).toBe('교환독서')
  })

  it('/ 에서 점검 화면으로 가는 링크를 보여준다 (홈 화면 앱엔 주소창이 없음)', () => {
    window.history.pushState({}, '', '/')
    render(<App />)
    expect(screen.getByRole('link', { name: t('home.openCheck') })).toHaveAttribute('href', '/check')
  })

  it('/check 에서는 check-page 를 보여준다', () => {
    window.history.pushState({}, '', '/check')
    render(<App />)
    expect(screen.getByTestId('check-page')).toBeInTheDocument()
  })

  it('/me 는 내 화면 자리표시', () => {
    window.history.pushState({}, '', '/me')
    render(<App />)
    expect(screen.getByTestId('me-page')).toBeInTheDocument()
  })

  it('/admin 은 관리자가 아니면 홈으로 돌아간다', async () => {
    window.history.pushState({}, '', '/admin')
    render(<App />)
    expect(screen.queryByTestId('admin-page')).not.toBeInTheDocument()
    await waitFor(() => expect(window.location.pathname).toBe('/'))
  })

  it('/ 에서도 인터넷이 끊기면 오프라인 배너를 보인다', () => {
    window.history.pushState({}, '', '/')
    const spy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    render(<App />)
    expect(screen.getByText(t('common.offline'))).toBeInTheDocument()
    spy.mockRestore()
  })
})
