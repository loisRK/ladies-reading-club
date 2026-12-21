import { Navigate, Outlet } from 'react-router'
import { useMe } from '../lib/queries'

/** 관리자가 아니면 홈으로 돌려보낸다. */
export function AdminOnly() {
  const me = useMe()
  if (me.isPending) return null
  return me.data?.role === 'admin' ? <Outlet /> : <Navigate to="/" replace />
}
