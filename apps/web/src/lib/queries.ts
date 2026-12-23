import { useQuery } from '@tanstack/react-query'
import { searchBooks } from './bookSearch'
import { fetchKdcClasses } from './kdc'
import { fetchBookEvents, fetchLibrary, fetchReceiveCount } from './library'
import { fetchMe, fetchMemberOverview, fetchMyShipping, fetchShippingOf } from './members'

export const qk = { me: ['me'], shipping: ['shipping'], overview: ['overview'],
  library: ['library'],
  kdc: ['kdc'],
  bookEvents: (id: number) => ['bookEvents', id],
  receiveCount: (year: string) => ['receiveCount', year],
  bookSearch: (q: string) => ['bookSearch', q],
  shippingOf: (ids: string[]) => ['shippingOf', ...[...ids].sort()],
} as const

export function useMe(enabled = true) {
  return useQuery({ queryKey: qk.me, queryFn: fetchMe, enabled })
}

export function useMyShipping() {
  return useQuery({ queryKey: qk.shipping, queryFn: fetchMyShipping })
}

export function useMemberOverview(enabled: boolean) {
  return useQuery({ queryKey: qk.overview, queryFn: fetchMemberOverview, enabled })
}

export function useLibrary() {
  return useQuery({ queryKey: qk.library, queryFn: fetchLibrary })
}

export function useShippingOf(ids: string[]) {
  return useQuery({
    queryKey: qk.shippingOf(ids),
    queryFn: () => fetchShippingOf(ids),
    enabled: ids.length > 0,
  })
}

export function useBookEvents(id: number) {
  return useQuery({ queryKey: qk.bookEvents(id), queryFn: () => fetchBookEvents(id) })
}

export function useBookSearch(q: string) {
  return useQuery({
    queryKey: qk.bookSearch(q),
    queryFn: () => searchBooks(q),
    enabled: q.trim() !== '',
    staleTime: 5 * 60 * 1000,
    retry: 0,
  })
}

/** 결산: 그해 주고받은 횟수. 카드가 보일 때만 */
export function useReceiveCount(year: string, enabled: boolean) {
  return useQuery({ queryKey: qk.receiveCount(year), queryFn: () => fetchReceiveCount(year), enabled })
}

/** 장르 이름표. 거의 안 바뀌니 한 번만 */
export function useKdcClasses() {
  return useQuery({ queryKey: qk.kdc, queryFn: fetchKdcClasses, staleTime: Infinity, retry: 0 })
}
