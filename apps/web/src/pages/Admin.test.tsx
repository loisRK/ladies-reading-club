import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { currentLocale, t } from '../i18n'
import type { MemberOverview } from '../lib/members'

const h = vi.hoisted(() => ({ fetchMe: vi.fn(), fetchMemberOverview: vi.fn(), approveMember: vi.fn() }))
vi.mock('../lib/members', async (orig) => ({
  ...(await orig<typeof import('../lib/members')>()),
  fetchMe: h.fetchMe,
  fetchMemberOverview: h.fetchMemberOverview,
  approveMember: h.approveMember,
}))

const { Admin } = await import('./Admin')
const { AdminOnly } = await import('./AdminOnly')
const { RpcError } = await import('../lib/members')
const { inviteMessage } = await import('./invite')

const m = (o: Partial<MemberOverview> & { id: string; displayName: string }): MemberOverview => ({
  status: 'active', createdAt: '2026-12-01T00:00:00Z', onboardedAt: '2026-12-01T01:00:00Z',
  installedAt: null, hasPush: false, pushTestedAt: null, ...o,
})
const rows: MemberOverview[] = [
  m({ id: 'a', displayName: '보리', installedAt: 'x', hasPush: true, pushTestedAt: 'y' }),
  m({ id: 'b', displayName: '모모', installedAt: 'x' }),
  m({ id: 'c', displayName: '두부', status: 'pending' }),
  m({ id: 'd', displayName: '콩이', status: 'pending', onboardedAt: null }),
]

function setup(path = '/admin') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const spy = vi.spyOn(qc, 'invalidateQueries')
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<div data-testid="home" />} />
          <Route element={<AdminOnly />}>
            <Route path="/admin" element={<Admin />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { spy }
}

beforeEach(() => {
  h.fetchMe.mockReset().mockResolvedValue({ id: 'a', displayName: '보리', role: 'admin', status: 'active', onboardedAt: 'x', pushTestedAt: null })
  h.fetchMemberOverview.mockReset().mockResolvedValue(rows)
  h.approveMember.mockReset().mockResolvedValue(undefined)
})
afterEach(() => vi.unstubAllGlobals())

describe('Admin', () => {
  it('관리자가 아니면 /로 보낸다', async () => {
    h.fetchMe.mockResolvedValue({ id: 'b', displayName: '모모', role: 'member', status: 'active', onboardedAt: 'x', pushTestedAt: null })
    setup()
    expect(await screen.findByTestId('home')).toBeInTheDocument()
    expect(screen.queryByTestId('admin-page')).not.toBeInTheDocument()
  })

  it('승인 대기에는 가입을 마친 pending 만, 아래 회색으로 아직 가입 중인 사람', async () => {
    setup()
    const ready = await screen.findByTestId('pending-ready')
    expect(within(ready).getByText('두부')).toBeInTheDocument()
    expect(within(ready).queryByText('콩이')).not.toBeInTheDocument()
    expect(within(ready).getByRole('button', { name: t('admin.approve') })).toBeInTheDocument()
    const joining = screen.getByTestId('pending-joining')
    expect(within(joining).getByText('콩이')).toBeInTheDocument()
    expect(within(joining).getByText(t('admin.notOnboarded'))).toBeInTheDocument()
    expect(within(joining).getByRole('button', { name: t('admin.approve') })).toBeInTheDocument()
  })

  it('[승인] → approveMember 후 overview 무효화, 진행 중엔 버튼 잠금', async () => {
    let done: () => void = () => {}
    h.approveMember.mockReturnValue(new Promise<void>((r) => (done = r)))
    const { spy } = setup()
    const btn = await within(await screen.findByTestId('pending-ready')).findByRole('button', { name: t('admin.approve') })
    fireEvent.click(btn)
    fireEvent.click(btn)
    expect(h.approveMember).toHaveBeenCalledTimes(1)
    expect(h.approveMember).toHaveBeenCalledWith('c')
    expect(btn).toBeDisabled()
    done()
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: ['overview'] }))
  })

  it('승인이 실패하면 이유를 보여 준다', async () => {
    h.approveMember.mockRejectedValue(new RpcError('error.notAdmin'))
    setup()
    fireEvent.click(await within(await screen.findByTestId('pending-ready')).findByRole('button', { name: t('admin.approve') }))
    expect(await screen.findByText(t('error.notAdmin'))).toBeInTheDocument()
  })

  it('설치 상태 세 칸 (✅/—)', async () => {
    setup()
    const boriRow = await screen.findByTestId('install-a')
    expect(boriRow).toHaveTextContent('보리')
    expect(boriRow.textContent?.match(/✅/g)).toHaveLength(3)
    const momo = screen.getByTestId('install-b')
    expect(momo.textContent?.match(/✅/g)).toHaveLength(1)
    expect(momo.textContent?.match(/—/g)).toHaveLength(2)
  })

  it('배송 정보는 어디에도 나오지 않는다', async () => {
    setup()
    await screen.findByTestId('install-a')
    expect(screen.getByTestId('admin-page').textContent).not.toMatch(/010-|주소/)
  })

  it('[초대 메시지 복사] → clipboard 에 inviteMessage', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, language: 'ko-KR', clipboard: { writeText } })
    setup()
    fireEvent.click(await screen.findByRole('button', { name: t('admin.copyInvite') }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(inviteMessage(window.location.origin, currentLocale())))
    expect(await screen.findByText(t('admin.copied'))).toBeInTheDocument()
  })

  it('복사가 안 되면 안내한다', async () => {
    vi.stubGlobal('navigator', { ...navigator, language: 'ko-KR', clipboard: { writeText: vi.fn().mockRejectedValue(new Error('x')) } })
    setup()
    fireEvent.click(await screen.findByRole('button', { name: t('admin.copyInvite') }))
    expect(await screen.findByText(t('error.unknown'))).toBeInTheDocument()
  })
})
