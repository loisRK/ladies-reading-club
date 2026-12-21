import { useQuery } from '@tanstack/react-query'
import { fetchMe, fetchMemberOverview, fetchMyShipping } from './members'

export const qk = { me: ['me'], shipping: ['shipping'], overview: ['overview'] } as const

export function useMe(enabled = true) {
  return useQuery({ queryKey: qk.me, queryFn: fetchMe, enabled })
}

export function useMyShipping() {
  return useQuery({ queryKey: qk.shipping, queryFn: fetchMyShipping })
}

export function useMemberOverview(enabled: boolean) {
  return useQuery({ queryKey: qk.overview, queryFn: fetchMemberOverview, enabled })
}
