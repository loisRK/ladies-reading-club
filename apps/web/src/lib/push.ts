import { callFunction } from './functions'
import { env, supabase } from './supabase'

export type PushCounts = { sent: number; removed: number; failed: number }

/** VAPID 공개키(base64url, padding 없음 가능) → applicationServerKey 바이트 */
export function urlBase64ToUint8Array(base64url: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64url.length % 4)) % 4)
  const base64 = (base64url + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

function pushSupported(): boolean {
  return (
    typeof Notification !== 'undefined' &&
    typeof PushManager !== 'undefined' &&
    'serviceWorker' in navigator &&
    env.vapidPublicKey !== ''
  )
}

/**
 * 알림 켜기. 이미 거절된 권한이면 허용 팝업을 다시 부르지 않는다
 * (iOS 는 한 번 거절하면 설정에서만 바꿀 수 있다).
 */
export async function enablePush(): Promise<'subscribed' | 'denied' | 'dismissed' | 'unsupported' | 'needs_login'> {
  // 동기 확인만 먼저. iOS Safari 는 탭의 사용자 활성화 안에서 허용 팝업을 띄워야 하므로
  // requestPermission 이 첫 await 여야 한다 (getSession 은 잠금·토큰 갱신으로 늦어질 수 있음).
  if (!pushSupported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const permission = await Notification.requestPermission()
  // default = 팝업을 그냥 닫음. 다시 눌러 묻게 할 수 있으므로 거절(denied)과 구분한다.
  if (permission === 'default') return 'dismissed'
  if (permission !== 'granted') return 'denied'
  if (!supabase) return 'needs_login'
  const { data } = await supabase.auth.getSession()
  if (!data.session) return 'needs_login'

  const reg = await navigator.serviceWorker.ready
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(env.vapidPublicKey),
    }))
  const json = sub.toJSON()
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys?.p256dh ?? '',
    p_auth: json.keys?.auth ?? '',
    p_user_agent: navigator.userAgent,
  })
  if (error) throw error
  return 'subscribed'
}

export class PushSendError extends Error {
  readonly status: number
  constructor(status: number, code: string) {
    super(code)
    this.status = status
  }
}

/** 본인 기기 전체로 테스트 알림. 10초 지연은 함수 안에서 기다린다. 실패 시 PushSendError. */
export async function sendTestPush(delaySeconds: 0 | 10): Promise<PushCounts> {
  const res = await callFunction<PushCounts>('send-push', { kind: 'test', delaySeconds })
  if (!res.ok) throw new PushSendError(res.status, res.code)
  return res.data
}

/** 아이콘 숫자. 0 이면 지운다. 지원하지 않으면 예외 없이 unsupported. */
export async function setBadge(n: number): Promise<'ok' | 'unsupported'> {
  if (typeof navigator.setAppBadge !== 'function') return 'unsupported'
  if (n === 0) await navigator.clearAppBadge()
  else await navigator.setAppBadge(n)
  return 'ok'
}
