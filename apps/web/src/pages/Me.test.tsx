import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '../i18n'

const h = vi.hoisted(() => ({ fetchMe: vi.fn(), fetchMyShipping: vi.fn(), clearShipping: vi.fn() }))
vi.mock('../lib/members', async (orig) => ({
  ...(await orig<typeof import('../lib/members')>()),
  fetchMe: h.fetchMe,
  fetchMyShipping: h.fetchMyShipping,
  clearShipping: h.clearShipping,
}))
vi.mock('../components/PushControls', () => ({ PushControls: () => <div data-testid="push-controls" /> }))
vi.mock('../lib/auth', () => ({ signOut: vi.fn().mockResolvedValue(undefined) }))

const { Me } = await import('./Me')
const { RpcError } = await import('../lib/members')

const shipping = { recipientName: '보리', phone: '010-1234-5678', address: '서울 마포구 ○○로 12', addressDetail: '101호' }
const me = (role: 'member' | 'admin') => ({
  id: 'u1', displayName: '보리', role, status: 'active', onboardedAt: 'x', pushTestedAt: null,
})

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const spy = vi.spyOn(qc, 'invalidateQueries')
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Me />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { spy }
}

beforeEach(() => {
  h.fetchMe.mockReset().mockResolvedValue(me('member'))
  h.fetchMyShipping.mockReset().mockResolvedValue(shipping)
  h.clearShipping.mockReset().mockResolvedValue(undefined)
})

describe('Me', () => {
  it('이름·알림·배송 정보 구역을 보여 준다', async () => {
    setup()
    expect(await screen.findByLabelText(t('name.label'))).toHaveValue('보리')
    expect(screen.getByTestId('push-controls')).toBeInTheDocument()
  })

  it('배송 정보가 있으면 요약과 [고치기]/[지우기]', async () => {
    setup()
    expect(await screen.findByText(/보리/, { selector: '[data-testid="shipping-summary"] *' })).toBeInTheDocument()
    const s = screen.getByTestId('shipping-summary')
    expect(s).toHaveTextContent('010-1234-5678')
    expect(s).toHaveTextContent('서울 마포구 ○○로 12')
    expect(s).toHaveTextContent('101호')
    expect(screen.getByRole('button', { name: t('me.shipping.edit') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('me.shipping.clear') })).toBeInTheDocument()
  })

  it('배송 정보가 없으면 [입력하기]', async () => {
    h.fetchMyShipping.mockResolvedValue(null)
    setup()
    fireEvent.click(await screen.findByRole('button', { name: t('me.shipping.add') }))
    expect(screen.getByLabelText(t('shipping.recipient'))).toHaveValue('')
  })

  it('[고치기]는 저장된 값으로 채운 폼을 연다, [취소]로 닫는다', async () => {
    setup()
    fireEvent.click(await screen.findByRole('button', { name: t('me.shipping.edit') }))
    expect(screen.getByLabelText(t('shipping.phone'))).toHaveValue('010-1234-5678')
    fireEvent.click(screen.getByRole('button', { name: t('common.cancel') }))
    expect(screen.getByTestId('shipping-summary')).toBeInTheDocument()
  })

  it('배송 정보를 못 불러오면 안내 + 다시 해 보기, 빈 폼은 열지 않는다', async () => {
    h.fetchMyShipping.mockRejectedValueOnce(new RpcError('error.unknown'))
    setup()
    expect(await screen.findByText(t('error.unknown'))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('me.shipping.add') })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(t('shipping.recipient'))).not.toBeInTheDocument()
    h.fetchMyShipping.mockResolvedValue(shipping)
    fireEvent.click(screen.getByRole('button', { name: t('common.retry') }))
    expect(await screen.findByTestId('shipping-summary')).toBeInTheDocument()
  })

  it('[지우기]는 한 번 더 확인한 뒤에만 지운다', async () => {
    const { spy } = setup()
    fireEvent.click(await screen.findByRole('button', { name: t('me.shipping.clear') }))
    expect(h.clearShipping).not.toHaveBeenCalled()
    expect(screen.getByText(t('me.shipping.clearAsk'))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t('common.cancel') }))
    expect(h.clearShipping).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: t('me.shipping.clear') }))
    fireEvent.click(screen.getByRole('button', { name: t('me.shipping.clearConfirm') }))
    await waitFor(() => expect(h.clearShipping).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: ['shipping'] }))
  })

  it('지우기가 실패하면 이유를 보여 준다', async () => {
    h.clearShipping.mockRejectedValue(new RpcError('error.unknown'))
    setup()
    fireEvent.click(await screen.findByRole('button', { name: t('me.shipping.clear') }))
    fireEvent.click(screen.getByRole('button', { name: t('me.shipping.clearConfirm') }))
    expect(await screen.findByText(t('error.unknown'))).toBeInTheDocument()
  })

  it('[관리]는 관리자에게만 보인다', async () => {
    setup()
    await screen.findByLabelText(t('name.label'))
    expect(screen.queryByRole('link', { name: t('me.admin') })).not.toBeInTheDocument()
  })

  it('관리자에게는 [관리] 링크', async () => {
    h.fetchMe.mockResolvedValue(me('admin'))
    setup()
    expect(await screen.findByRole('link', { name: t('me.admin') })).toHaveAttribute('href', '/admin')
  })

  it('로그아웃 버튼이 있다', async () => {
    setup()
    expect(await screen.findByRole('button', { name: t('entry.signOut') })).toBeInTheDocument()
  })
})
