import { useEffect, useState } from 'react'
import { t } from '../i18n'

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine !== false)
  useEffect(() => {
    const goOnline = () => setOnline(true)
    const goOffline = () => setOnline(false)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])
  return online
}

/** A5: 인터넷이 끊기면 화면 위쪽에 한 줄 안내. */
export function OfflineBanner() {
  const online = useOnline()
  if (online) return null
  return (
    <div role="status" className="bg-magenta px-4 py-3 text-center text-sm text-on-primary">
      {t('common.offline')}
    </div>
  )
}
