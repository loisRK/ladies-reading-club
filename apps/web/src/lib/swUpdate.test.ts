import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { watchForUpdates, type UpdatableRegistration } from './swUpdate'

function fakeReg(installing = false) {
  return {
    installing: installing ? {} : null,
    update: vi.fn<() => Promise<unknown>>().mockResolvedValue(undefined),
  } satisfies UpdatableRegistration & { update: ReturnType<typeof vi.fn> }
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('watchForUpdates', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    setVisibility('visible')
  })

  it('앱을 다시 열면(화면이 보이게 되면) 새 버전을 확인한다', () => {
    const reg = fakeReg()
    const stop = watchForUpdates(reg, { intervalMs: 60_000, isOnline: () => true })
    setVisibility('hidden')
    expect(reg.update).not.toHaveBeenCalled()
    setVisibility('visible')
    expect(reg.update).toHaveBeenCalledTimes(1)
    stop()
  })

  it('켜 둔 동안에는 주기적으로 확인한다', () => {
    const reg = fakeReg()
    const stop = watchForUpdates(reg, { intervalMs: 60_000, isOnline: () => true })
    vi.advanceTimersByTime(120_000)
    expect(reg.update).toHaveBeenCalledTimes(2)
    stop()
  })

  it('오프라인이거나 이미 설치 중이면 확인하지 않는다', () => {
    const offline = fakeReg()
    const s1 = watchForUpdates(offline, { intervalMs: 60_000, isOnline: () => false })
    setVisibility('visible')
    vi.advanceTimersByTime(60_000)
    expect(offline.update).not.toHaveBeenCalled()
    s1()

    const installing = fakeReg(true)
    const s2 = watchForUpdates(installing, { intervalMs: 60_000, isOnline: () => true })
    setVisibility('visible')
    expect(installing.update).not.toHaveBeenCalled()
    s2()
  })

  it('정리하면 더 이상 확인하지 않는다', () => {
    const reg = fakeReg()
    watchForUpdates(reg, { intervalMs: 60_000, isOnline: () => true })()
    setVisibility('visible')
    vi.advanceTimersByTime(60_000)
    expect(reg.update).not.toHaveBeenCalled()
  })

  it('확인 실패(서버 응답 없음)는 조용히 넘긴다', async () => {
    const reg = fakeReg()
    reg.update.mockRejectedValue(new Error('network'))
    const stop = watchForUpdates(reg, { intervalMs: 60_000, isOnline: () => true })
    setVisibility('visible')
    await Promise.resolve()
    expect(reg.update).toHaveBeenCalledTimes(1)
    stop()
  })
})
