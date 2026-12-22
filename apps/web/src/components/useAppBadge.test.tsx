import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Library } from '../domain/library'
import type { Me } from '../lib/members'
import { qk } from '../lib/queries'

const setBadge = vi.hoisted(() => vi.fn())
vi.mock('../lib/push', () => ({ setBadge }))

const { useAppBadge } = await import('./useAppBadge')

type Item = { status: string; passTo: string | null }
const lib = (items: Item[]): Library =>
  ({
    books: items.map((i) => ({ state: { book: { status: i.status, holder: 'x', passTo: i.passTo }, queue: [] } })),
  }) as unknown as Library
const me = (status: string): Me => ({ id: 'me', status }) as unknown as Me

const incoming = (n: number): Library => lib(Array.from({ length: n }, () => ({ status: 'READY_TO_PASS', passTo: 'me' })))

function setup(seed: { me?: Me; library?: Library } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  if (seed.me) qc.setQueryData(qk.me, seed.me)
  if (seed.library) qc.setQueryData(qk.library, seed.library)
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  )
  return { qc, ...renderHook(() => useAppBadge(), { wrapper }) }
}

beforeEach(() => {
  setBadge.mockReset()
  setBadge.mockResolvedValue('ok')
})

describe('useAppBadge', () => {
  it('badge-follows-library: 받을 책 수를 따라간다', async () => {
    const { qc } = setup({ me: me('active'), library: incoming(2) })
    await waitFor(() => expect(setBadge).toHaveBeenLastCalledWith(2))
    act(() => {
      qc.setQueryData(qk.library, incoming(0))
    })
    await waitFor(() => expect(setBadge).toHaveBeenLastCalledWith(0))
  })

  it('badge-not-active: pending 이면 부르지 않는다', async () => {
    setup({ me: me('pending'), library: incoming(2) })
    await new Promise((r) => setTimeout(r, 20))
    expect(setBadge).not.toHaveBeenCalled()
  })

  it('badge-not-active: Library 가 없으면 부르지 않는다', async () => {
    setup({ me: me('active') })
    await new Promise((r) => setTimeout(r, 20))
    expect(setBadge).not.toHaveBeenCalled()
  })

  it('badge-unsupported: unsupported 여도 예외 없음', async () => {
    setBadge.mockResolvedValue('unsupported')
    setup({ me: me('active'), library: incoming(1) })
    await waitFor(() => expect(setBadge).toHaveBeenCalledWith(1))
  })

  it('badge-rejects: reject 되어도 조용히 넘어간다', async () => {
    setBadge.mockRejectedValue(new Error('boom'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    setup({ me: me('active'), library: incoming(1) })
    await waitFor(() => expect(setBadge).toHaveBeenCalledTimes(1))
    await new Promise((r) => setTimeout(r, 20))
    expect(warn).not.toHaveBeenCalled()
    expect(err).not.toHaveBeenCalled()
    warn.mockRestore()
    err.mockRestore()
  })

  it('같은 숫자로 다시 렌더되면 다시 부르지 않는다', async () => {
    const { qc } = setup({ me: me('active'), library: incoming(2) })
    await waitFor(() => expect(setBadge).toHaveBeenCalledTimes(1))
    act(() => {
      qc.setQueryData(qk.library, incoming(2))
    })
    await new Promise((r) => setTimeout(r, 20))
    expect(setBadge).toHaveBeenCalledTimes(1)
  })
})
