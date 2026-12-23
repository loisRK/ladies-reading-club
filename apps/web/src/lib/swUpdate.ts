/**
 * 홈 화면 아이콘으로 연 앱이 새 버전을 받아 오게 한다.
 *
 * 아이폰은 홈 화면 앱을 다시 열 때 새로 띄우지 않고 멈춰 둔 화면을 이어서 보여 준다.
 * 이때는 페이지 이동이 없어서 브라우저가 sw.js 새 버전을 스스로 확인하지 않는다.
 * 그래서 화면이 다시 보일 때와 켜 둔 동안 주기적으로 직접 확인한다.
 * 새 버전이 설치되면 registerType: 'autoUpdate' 가 화면을 새로고침한다.
 */
export interface UpdatableRegistration {
  readonly installing: unknown
  update(): Promise<unknown>
}

interface Options {
  intervalMs?: number
  isOnline?: () => boolean
}

export function watchForUpdates(reg: UpdatableRegistration, opts: Options = {}): () => void {
  const intervalMs = opts.intervalMs ?? 30 * 60 * 1000
  const isOnline = opts.isOnline ?? (() => navigator.onLine)

  const check = () => {
    if (reg.installing || !isOnline()) return
    reg.update().catch(() => undefined)
  }
  const onVisible = () => {
    if (document.visibilityState === 'visible') check()
  }

  document.addEventListener('visibilitychange', onVisible)
  const timer = setInterval(check, intervalMs)
  return () => {
    document.removeEventListener('visibilitychange', onVisible)
    clearInterval(timer)
  }
}
