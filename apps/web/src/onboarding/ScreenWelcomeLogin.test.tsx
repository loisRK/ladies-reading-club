import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '../i18n'

const h = vi.hoisted(() => ({ google: vi.fn() }))
vi.mock('../lib/auth', () => ({
  signInWithGoogle: h.google,
}))

const { ScreenWelcomeLogin } = await import('./ScreenWelcomeLogin')

beforeEach(() => {
  h.google.mockReset().mockResolvedValue(undefined)
})

describe('ScreenWelcomeLogin', () => {
  it('환영 문구와 3줄 설명, Google 버튼을 보여 준다', () => {
    render(<ScreenWelcomeLogin />)
    expect(screen.getByRole('heading', { name: (n) => n.replace(/\s+/g, ' ') === t('welcome.title').replace(/\n/g, ' ') })).toBeInTheDocument()
    for (const k of ['welcome.point1', 'welcome.point2', 'welcome.point3'] as const) {
      expect(screen.getByText(t(k))).toBeInTheDocument()
    }
    fireEvent.click(screen.getByRole('button', { name: t('login.google') }))
    expect(h.google).toHaveBeenCalledWith('/')
  })

  it('fit: Google 버튼은 화면 아래에 붙어 있어 스크롤 없이 보인다', () => {
    render(<ScreenWelcomeLogin />)
    const cta = screen.getByTestId('login-cta')
    expect(cta.className).toContain('sticky')
    expect(cta.className).toContain('bottom-0')
    expect(within(cta).getByRole('button', { name: t('login.google') })).toBeInTheDocument()
  })

  it('이메일 로그인은 보이지 않는다 (기본 메일에 코드가 없어 구글만 둔다)', () => {
    render(<ScreenWelcomeLogin />)
    expect(screen.queryByRole('button', { name: t('login.emailToggle') })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(t('login.emailLabel'))).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('login.sendCode') })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })

  it('Google 시작이 실패하면 안내한다', async () => {
    h.google.mockRejectedValue(new Error('x'))
    render(<ScreenWelcomeLogin />)
    fireEvent.click(screen.getByRole('button', { name: t('login.google') }))
    expect(await screen.findByText(t('login.googleFailed'))).toBeInTheDocument()
  })
})
