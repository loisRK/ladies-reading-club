import { useEffect, useRef } from 'react'
import { incomingCount } from '../domain/home'
import { setBadge } from '../lib/push'
import { useLibrary, useMe } from '../lib/queries'

/** 앱 아이콘 배지를 "내가 받을 책" 수에 맞춘다. 홈의 받을 책 칸과 같은 함수를 쓴다. */
export function useAppBadge(): void {
  const me = useMe()
  const lib = useLibrary()
  const active = me.data?.status === 'active'
  const count = active && lib.data && me.data ? incomingCount(lib.data, me.data.id) : null
  const sent = useRef<number | null>(null)

  useEffect(() => {
    if (count === null || sent.current === count) return
    sent.current = count
    setBadge(count).catch(() => {})
  }, [count])
}
