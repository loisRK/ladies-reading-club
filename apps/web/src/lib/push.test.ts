import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const getSession = vi.fn()
vi.mock('./supabase', () => ({
  supabase: { auth: { getSession: () => getSession() }, rpc: vi.fn() },
  env: { vapidPublicKey: 'AQAB' },
  missingConfig: [],
}))

const { urlBase64ToUint8Array, enablePush, setBadge } = await import('./push')

describe('urlBase64ToUint8Array', () => {
  it('base64url 을 바이트로 바꾼다', () => {
    expect(Array.from(urlBase64ToUint8Array('AQAB'))).toEqual([1, 0, 1])
  })

  it('- 와 _ 가 섞인 값을 처리한다', () => {
    // 0xfb 0xff 0xbf → 표준 base64 "+/+/" → base64url "-_-_"
    expect(Array.from(urlBase64ToUint8Array('-_-_'))).toEqual([0xfb, 0xff, 0xbf])
  })

  it('padding 없는 값을 처리한다', () => {
    expect(Array.from(urlBase64ToUint8Array('AQ'))).toEqual([1])
    expect(Array.from(urlBase64ToUint8Array('AQA'))).toEqual([1, 0])
  })
})

describe('enablePush', () => {
  beforeEach(() => {
    vi.stubGlobal('PushManager', function PushManager() {})
    Object.defineProperty(navigator, 'serviceWorker', { value: {}, configurable: true })
    getSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(navigator, 'serviceWorker')
  })

  it('권한이 이미 denied 이면 requestPermission 을 부르지 않고 denied', async () => {
    const requestPermission = vi.fn()
    vi.stubGlobal('Notification', { permission: 'denied', requestPermission })
    await expect(enablePush()).resolves.toBe('denied')
    expect(requestPermission).not.toHaveBeenCalled()
  })

  it('Notification 이 없으면 unsupported', async () => {
    vi.stubGlobal('Notification', undefined)
    await expect(enablePush()).resolves.toBe('unsupported')
  })

  it('requestPermission 이 getSession 보다 먼저 불린다 (탭 활성화 안에서 팝업)', async () => {
    const order: string[] = []
    vi.stubGlobal('Notification', {
      permission: 'default',
      requestPermission: vi.fn(async () => {
        order.push('requestPermission')
        return 'denied'
      }),
    })
    getSession.mockImplementation(async () => {
      order.push('getSession')
      return { data: { session: { user: { id: 'u1' } } } }
    })
    await enablePush()
    expect(order[0]).toBe('requestPermission')
    expect(order).not.toContain('getSession')
  })

  it('허용했지만 로그인 안 했으면 needs_login (세션은 허용 뒤에 확인)', async () => {
    const order: string[] = []
    vi.stubGlobal('Notification', {
      permission: 'default',
      requestPermission: vi.fn(async () => {
        order.push('requestPermission')
        return 'granted'
      }),
    })
    getSession.mockImplementation(async () => {
      order.push('getSession')
      return { data: { session: null } }
    })
    await expect(enablePush()).resolves.toBe('needs_login')
    expect(order).toEqual(['requestPermission', 'getSession'])
  })

  it('허용 팝업에서 거절하면 denied', async () => {
    vi.stubGlobal('Notification', {
      permission: 'default',
      requestPermission: vi.fn().mockResolvedValue('denied'),
    })
    await expect(enablePush()).resolves.toBe('denied')
  })

  it('허용 팝업을 그냥 닫으면(default) denied 가 아니라 dismissed', async () => {
    vi.stubGlobal('Notification', {
      permission: 'default',
      requestPermission: vi.fn().mockResolvedValue('default'),
    })
    await expect(enablePush()).resolves.toBe('dismissed')
  })
})

describe('setBadge', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'setAppBadge')
    Reflect.deleteProperty(navigator, 'clearAppBadge')
  })

  it('setAppBadge 가 없으면 unsupported (예외 없음)', async () => {
    await expect(setBadge(3)).resolves.toBe('unsupported')
  })

  it('숫자는 setAppBadge, 0 은 clearAppBadge', async () => {
    const set = vi.fn().mockResolvedValue(undefined)
    const clear = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'setAppBadge', { value: set, configurable: true })
    Object.defineProperty(navigator, 'clearAppBadge', { value: clear, configurable: true })
    await expect(setBadge(3)).resolves.toBe('ok')
    expect(set).toHaveBeenCalledWith(3)
    await expect(setBadge(0)).resolves.toBe('ok')
    expect(clear).toHaveBeenCalled()
  })
})
