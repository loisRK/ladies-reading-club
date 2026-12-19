import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '../i18n'

const h = vi.hoisted(() => ({ google: vi.fn(), send: vi.fn(), verify: vi.fn() }))
vi.mock('../lib/auth', () => ({
  signInWithGoogle: h.google,
  sendEmailCode: h.send,
  verifyEmailCode: h.verify,
}))

const { ScreenWelcomeLogin } = await import('./ScreenWelcomeLogin')

beforeEach(() => {
  h.google.mockReset().mockResolvedValue(undefined)
  h.send.mockReset().mockResolvedValue(undefined)
  h.verify.mockReset().mockResolvedValue('ok')
})

describe('ScreenWelcomeLogin', () => {
  it('환영 문구와 3줄 설명, Google 버튼을 보여 준다', () => {
    render(<ScreenWelcomeLogin />)
    expect(screen.getByRole('heading', { name: t('welcome.title') })).toBeInTheDocument()
    for (const k of ['welcome.point1', 'welcome.point2', 'welcome.point3'] as const) {
      expect(screen.getByText(t(k))).toBeInTheDocument()
    }
    fireEvent.click(screen.getByRole('button', { name: t('login.google') }))
    expect(h.google).toHaveBeenCalledWith('/')
  })

  it('이메일 코드: 보낸 뒤 코드 칸에는 숫자만 6자리까지 들어간다', async () => {
    render(<ScreenWelcomeLogin />)
    fireEvent.click(screen.getByRole('button', { name: t('login.emailToggle') }))
    fireEvent.change(screen.getByLabelText(t('login.emailLabel')), { target: { value: ' bori@example.com ' } })
    fireEvent.click(screen.getByRole('button', { name: t('login.sendCode') }))
    await waitFor(() => expect(h.send).toHaveBeenCalledWith('bori@example.com'))
    const code = await screen.findByLabelText(t('login.codeLabel'))
    expect(code).toHaveAttribute('inputmode', 'numeric')
    fireEvent.change(code, { target: { value: 'a1b2c3d4e5f6g7' } })
    expect(code).toHaveValue('123456')
    fireEvent.click(screen.getByRole('button', { name: t('login.verify') }))
    await waitFor(() => expect(h.verify).toHaveBeenCalledWith('bori@example.com', '123456'))
  })

  it('붙여넣기 "123 456" 도 123456 으로 받아 [확인]이 켜진다', async () => {
    render(<ScreenWelcomeLogin />)
    fireEvent.click(screen.getByRole('button', { name: t('login.emailToggle') }))
    fireEvent.change(screen.getByLabelText(t('login.emailLabel')), { target: { value: 'a@b.co' } })
    fireEvent.click(screen.getByRole('button', { name: t('login.sendCode') }))
    const code = await screen.findByLabelText(t('login.codeLabel'))
    expect(code).not.toHaveAttribute('maxlength')
    fireEvent.change(code, { target: { value: '123 456' } })
    expect(code).toHaveValue('123456')
    expect(screen.getByRole('button', { name: t('login.verify') })).toBeEnabled()
  })

  it('6자리가 안 되면 [확인]이 꺼져 있고, 틀린 코드는 안내한다', async () => {
    h.verify.mockResolvedValue('wrong_or_expired')
    render(<ScreenWelcomeLogin />)
    fireEvent.click(screen.getByRole('button', { name: t('login.emailToggle') }))
    fireEvent.change(screen.getByLabelText(t('login.emailLabel')), { target: { value: 'a@b.co' } })
    fireEvent.click(screen.getByRole('button', { name: t('login.sendCode') }))
    const code = await screen.findByLabelText(t('login.codeLabel'))
    fireEvent.change(code, { target: { value: '123' } })
    expect(screen.getByRole('button', { name: t('login.verify') })).toBeDisabled()
    fireEvent.change(code, { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: t('login.verify') }))
    expect(await screen.findByText(t('login.codeWrong'))).toBeInTheDocument()
  })

  it('Google 시작이 실패하면 안내한다', async () => {
    h.google.mockRejectedValue(new Error('x'))
    render(<ScreenWelcomeLogin />)
    fireEvent.click(screen.getByRole('button', { name: t('login.google') }))
    expect(await screen.findByText(t('login.googleFailed'))).toBeInTheDocument()
  })
})
