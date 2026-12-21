import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '../i18n'

const h = vi.hoisted(() => ({ enablePush: vi.fn(), sendTestPush: vi.fn(), markPushReceived: vi.fn() }))
vi.mock('../lib/push', () => ({ enablePush: h.enablePush, sendTestPush: h.sendTestPush }))
vi.mock('../lib/auth', () => ({ markPushReceived: h.markPushReceived }))

const { PushControls } = await import('./PushControls')

function fakeNotification(permission: NotificationPermission | null) {
  if (permission === null) vi.stubGlobal('Notification', undefined)
  else vi.stubGlobal('Notification', { permission })
}

beforeEach(() => {
  h.enablePush.mockReset()
  h.sendTestPush.mockReset().mockResolvedValue({ sent: 1, removed: 0, failed: 0 })
  h.markPushReceived.mockReset().mockResolvedValue(undefined)
})
afterEach(() => vi.unstubAllGlobals())

describe('PushControls', () => {
  it('꺼져 있으면 [알림 켜기]를 보여 주고, 켜지면 테스트 알림 단계로 간다', async () => {
    fakeNotification('default')
    h.enablePush.mockResolvedValue('subscribed')
    render(<PushControls />)
    expect(screen.getByText(t('push.status.off'))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t('push.enable') }))
    expect(await screen.findByText(t('push.status.on'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('push.sendTest') })).toBeInTheDocument()
    // 켜자마자 테스트 알림을 자동으로 한 번 보내고 "알림 왔나요?" 를 묻는다
    expect(await screen.findByText(t('push.didItArrive'))).toBeInTheDocument()
    expect(h.sendTestPush).toHaveBeenCalledTimes(1)
    expect(h.sendTestPush).toHaveBeenCalledWith(0)
  })

  it('켠 직후 자동 테스트 알림이 0개 기기로 나가면 다시 켜 달라고 한다', async () => {
    fakeNotification('default')
    h.enablePush.mockResolvedValue('subscribed')
    h.sendTestPush.mockResolvedValue({ sent: 0, removed: 0, failed: 0 })
    render(<PushControls />)
    fireEvent.click(screen.getByRole('button', { name: t('push.enable') }))
    expect(await screen.findByText(t('push.noDevice'))).toBeInTheDocument()
    expect(screen.queryByText(t('push.didItArrive'))).toBeNull()
  })

  it('거부했으면 설정 안내 그림과 문구를 보여 준다', async () => {
    fakeNotification('default')
    h.enablePush.mockResolvedValue('denied')
    render(<PushControls />)
    fireEvent.click(screen.getByRole('button', { name: t('push.enable') }))
    expect(await screen.findByText(t('push.deniedHelp'))).toBeInTheDocument()
    expect(screen.getByTestId('push-denied-figure')).toBeInTheDocument()
  })

  it('이미 거부된 기기는 처음부터 설정 안내를 보여 준다', () => {
    fakeNotification('denied')
    render(<PushControls />)
    expect(screen.getByText(t('push.deniedHelp'))).toBeInTheDocument()
  })

  it('알림을 못 받는 기기는 그렇다고 알려 주고 버튼이 없다', () => {
    fakeNotification(null)
    render(<PushControls />)
    expect(screen.getByText(t('push.status.unsupported'))).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('켜진 기기: 테스트 알림을 보내면 "알림 왔나요?" 와 [받았어요]가 나오고 누르면 기록한다', async () => {
    fakeNotification('granted')
    render(<PushControls />)
    expect(screen.getByText(t('push.status.on'))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t('push.sendTest') }))
    expect(await screen.findByText(t('push.didItArrive'))).toBeInTheDocument()
    expect(h.sendTestPush).toHaveBeenCalledWith(0)
    fireEvent.click(screen.getByRole('button', { name: t('push.received') }))
    await waitFor(() => expect(h.markPushReceived).toHaveBeenCalled())
    expect(await screen.findByText(t('push.receivedSaved'))).toBeInTheDocument()
  })

  it('보낼 기기가 없으면(0개) 알림을 다시 켜 달라고 한다', async () => {
    fakeNotification('granted')
    h.sendTestPush.mockResolvedValue({ sent: 0, removed: 0, failed: 0 })
    render(<PushControls />)
    fireEvent.click(screen.getByRole('button', { name: t('push.sendTest') }))
    expect(await screen.findByText(t('push.noDevice'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('push.enable') })).toBeInTheDocument()
  })
})
