import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '../i18n'
import type { Shipping } from '../lib/members'

const h = vi.hoisted(() => ({
  me: { data: { displayName: '보리' } as { displayName: string } | undefined, isPending: false, isError: false },
  shipping: { data: null as Shipping | null | undefined, isPending: false, isError: false, refetch: vi.fn() },
  updateDisplayName: vi.fn(),
  finishOnboarding: vi.fn(),
  saveShipping: vi.fn(),
}))
vi.mock('../lib/queries', () => ({
  qk: { me: ['me'], shipping: ['shipping'], overview: ['overview'] },
  useMe: () => h.me,
  useMyShipping: () => h.shipping,
}))
vi.mock('../lib/members', async (orig) => ({
  ...(await orig<typeof import('../lib/members')>()),
  updateDisplayName: h.updateDisplayName,
  finishOnboarding: h.finishOnboarding,
  saveShipping: h.saveShipping,
}))
vi.mock('../lib/push', () => ({ enablePush: vi.fn(), sendTestPush: vi.fn() }))
vi.mock('../lib/auth', () => ({ markPushReceived: vi.fn() }))

const { OnboardingSteps } = await import('./OnboardingSteps')

let qc: QueryClient
function setup() {
  qc = new QueryClient()
  const invalidate = vi.spyOn(qc, 'invalidateQueries')
  render(
    <QueryClientProvider client={qc}>
      <OnboardingSteps />
    </QueryClientProvider>,
  )
  return { invalidate }
}

beforeEach(() => {
  vi.stubGlobal('Notification', { permission: 'default' })
  h.me.data = { displayName: '보리' }
  h.shipping.data = null
  h.shipping.isPending = false
  h.updateDisplayName.mockReset().mockResolvedValue(undefined)
  h.finishOnboarding.mockReset().mockResolvedValue(undefined)
  h.saveShipping.mockReset().mockResolvedValue(undefined)
})

async function goToShipping() {
  fireEvent.click(screen.getByRole('button', { name: t('name.save') }))
  await screen.findByText(t('push.title'))
  fireEvent.click(screen.getByRole('button', { name: t('common.next') }))
  await screen.findByText(t('shipping.intro'))
}

describe('OnboardingSteps', () => {
  it('항상 이름 단계부터 시작하고 가입 때 채워진 이름이 들어 있다', () => {
    setup()
    expect(screen.getByLabelText(t('name.label'))).toHaveValue('보리')
  })

  it('v11-progress: 진행 점은 로그인 다음인 2/5부터, 이름 안내 문구', () => {
    setup()
    expect(screen.getByText(t('onboarding.step', { n: 2, total: 5 }))).toBeInTheDocument()
    expect(screen.getByText(t('onboarding.nameHint'))).toBeInTheDocument()
  })

  it('이름 저장 → 알림 → 배송 순서로 간다', async () => {
    setup()
    fireEvent.change(screen.getByLabelText(t('name.label')), { target: { value: ' 모모 ' } })
    fireEvent.click(screen.getByRole('button', { name: t('name.save') }))
    await waitFor(() => expect(h.updateDisplayName).toHaveBeenCalledWith('모모'))
    expect(await screen.findByText(t('push.title'))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t('common.next') }))
    expect(await screen.findByText(t('shipping.intro'))).toBeInTheDocument()
  })

  it('resume-prefilled: 다시 열면 이름부터, 저장된 배송 값이 채워져 있다', async () => {
    h.me.data = { displayName: '두부' }
    h.shipping.data = { recipientName: '콩이', phone: '01011112222', address: '부산 ○○로 1', addressDetail: '2층' }
    setup()
    expect(screen.getByLabelText(t('name.label'))).toHaveValue('두부')
    await goToShipping()
    expect(screen.getByLabelText(t('shipping.recipient'))).toHaveValue('콩이')
    expect(screen.getByLabelText(t('shipping.addressDetail'))).toHaveValue('2층')
  })

  it('[저장하고 다음]: 저장한 뒤 finishOnboarding 을 부르고 me 를 다시 가져온다', async () => {
    const { invalidate } = setup()
    await goToShipping()
    fireEvent.change(screen.getByLabelText(t('shipping.recipient')), { target: { value: '보리' } })
    fireEvent.change(screen.getByLabelText(t('shipping.phone')), { target: { value: '01012345678' } })
    fireEvent.change(screen.getByLabelText(t('shipping.address')), { target: { value: '서울' } })
    fireEvent.click(screen.getByRole('button', { name: t('shipping.saveNext') }))
    await waitFor(() => expect(h.finishOnboarding).toHaveBeenCalledTimes(1))
    expect(h.saveShipping).toHaveBeenCalled()
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['me'] }))
  })

  it('[나중에 할게요]도 finishOnboarding 을 부르고 배송은 저장하지 않는다', async () => {
    const { invalidate } = setup()
    await goToShipping()
    fireEvent.click(screen.getByRole('button', { name: t('shipping.later') }))
    await waitFor(() => expect(h.finishOnboarding).toHaveBeenCalledTimes(1))
    expect(h.saveShipping).not.toHaveBeenCalled()
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['me'] }))
  })

  it('finishOnboarding 이 실패하면 안내하고 다시 누를 수 있다', async () => {
    h.finishOnboarding.mockRejectedValueOnce(new Error('x'))
    setup()
    await goToShipping()
    fireEvent.click(screen.getByRole('button', { name: t('shipping.later') }))
    expect(await screen.findByText(t('onboarding.finishFailed'))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t('shipping.later') }))
    await waitFor(() => expect(h.finishOnboarding).toHaveBeenCalledTimes(2))
  })

  it('[나중에 할게요]를 두 번 눌러도 finishOnboarding 은 한 번만 부른다', async () => {
    h.finishOnboarding.mockReturnValue(new Promise(() => {}))
    setup()
    await goToShipping()
    const later = screen.getByRole('button', { name: t('shipping.later') })
    fireEvent.click(later)
    fireEvent.click(later)
    expect(h.finishOnboarding).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: t('shipping.later') })).toBeDisabled()
    expect(screen.getByRole('button', { name: t('shipping.saveNext') })).toBeDisabled()
  })

  it('저장하고 다음 직후 다시 눌러도 finishOnboarding 은 한 번만 부른다', async () => {
    h.finishOnboarding.mockReturnValue(new Promise(() => {}))
    setup()
    await goToShipping()
    fireEvent.change(screen.getByLabelText(t('shipping.recipient')), { target: { value: '보리' } })
    fireEvent.change(screen.getByLabelText(t('shipping.phone')), { target: { value: '01012345678' } })
    fireEvent.change(screen.getByLabelText(t('shipping.address')), { target: { value: '서울' } })
    const save = screen.getByRole('button', { name: t('shipping.saveNext') })
    fireEvent.click(save)
    await waitFor(() => expect(h.finishOnboarding).toHaveBeenCalledTimes(1))
    fireEvent.click(save)
    fireEvent.click(screen.getByRole('button', { name: t('shipping.later') }))
    await new Promise((r) => setTimeout(r, 20))
    expect(h.finishOnboarding).toHaveBeenCalledTimes(1)
    expect(h.saveShipping).toHaveBeenCalledTimes(1)
  })
})
