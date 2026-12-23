import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '../i18n'

const h = vi.hoisted(() => ({
  signOut: vi.fn(),
  shipping: { data: null, isPending: false, isError: false, refetch: vi.fn() },
  me: { data: { displayName: '보리' }, isPending: false, isError: false },
}))
vi.mock('../lib/auth', () => ({ signOut: h.signOut, markPushReceived: vi.fn() }))
vi.mock('../lib/push', () => ({ enablePush: vi.fn(), sendTestPush: vi.fn() }))
vi.mock('../lib/members', async (orig) => ({
  ...(await orig<typeof import('../lib/members')>()),
  updateDisplayName: vi.fn(),
  saveShipping: vi.fn(),
}))
vi.mock('../lib/queries', () => ({
  qk: { me: ['me'], shipping: ['shipping'], overview: ['overview'] },
  useMe: () => h.me,
  useMyShipping: () => h.shipping,
}))

const { ScreenWaiting } = await import('./ScreenWaiting')

function setup() {
  const qc = new QueryClient()
  qc.setQueryData(['me'], { displayName: '보리' })
  qc.setQueryData(['shipping'], { address: '비밀 주소' })
  const clear = vi.spyOn(qc, 'clear')
  render(
    <QueryClientProvider client={qc}>
      <ScreenWaiting />
    </QueryClientProvider>,
  )
  return { qc, clear }
}

beforeEach(() => {
  vi.stubGlobal('Notification', { permission: 'granted' })
  h.shipping = { data: null, isPending: false, isError: false, refetch: vi.fn() }
  h.signOut.mockReset().mockResolvedValue(undefined)
})

describe('ScreenWaiting', () => {
  it('승인 대기 안내를 보여 주고 책장·현황으로 가는 링크는 없다', () => {
    setup()
    expect(screen.getByText(t('waiting.title'))).toBeInTheDocument()
    expect(screen.getByText(t('waiting.body').replace(/\n/g, ' '))).toBeInTheDocument()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('알림 컨트롤이 있다', () => {
    setup()
    expect(screen.getByRole('button', { name: t('push.sendTest') })).toBeInTheDocument()
  })

  it('[배송 정보 고치기]로 배송 폼을 펼친다', () => {
    setup()
    expect(screen.queryByLabelText(t('shipping.recipient'))).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: t('waiting.editShipping') }))
    expect(screen.getByLabelText(t('shipping.recipient'))).toBeInTheDocument()
  })

  it('배송 정보를 못 불러오면 빈 폼 대신 오류 문구와 [다시 해 보기]', () => {
    h.shipping = { data: null, isPending: false, isError: true, refetch: vi.fn() }
    setup()
    fireEvent.click(screen.getByRole('button', { name: t('waiting.editShipping') }))
    expect(screen.queryByLabelText(t('shipping.recipient'))).toBeNull()
    expect(screen.getByText(t('error.unknown'))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t('common.retry') }))
    expect(h.shipping.refetch).toHaveBeenCalled()
  })

  it('[이름 바꾸기]로 이름 칸을 펼친다', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: t('waiting.editName') }))
    expect(screen.getByLabelText(t('name.label'))).toHaveValue('보리')
  })

  it('로그아웃하면 이전 사람의 캐시(이름·주소)를 모두 비운다', async () => {
    const { qc, clear } = setup()
    fireEvent.click(screen.getByRole('button', { name: t('entry.signOut') }))
    await waitFor(() => expect(clear).toHaveBeenCalled())
    expect(h.signOut).toHaveBeenCalled()
    expect(qc.getQueryData(['shipping'])).toBeUndefined()
  })
})
