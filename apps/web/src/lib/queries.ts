import { useQuery } from '@tanstack/react-query'
import { fetchBookEvents, fetchLibrary } from './library'
import { fetchMe, fetchMemberOverview, fetchMyShipping } from './members'

export const qk = { me: ['me'], shipping: ['shipping'], overview: ['overview'],
  library: ['library'],
  bookEvents: (id: number) => ['bookEvents', id],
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

export function useBookEvents(id: number) {
  return useQuery({ queryKey: qk.bookEvents(id), queryFn: () => fetchBookEvents(id) })
}
