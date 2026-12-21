import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ signInWithOAuth: vi.fn() }))
vi.mock('./supabase', () => ({ supabase: { auth: { signInWithOAuth: h.signInWithOAuth } }, missingConfig: [] }))

const { signInWithGoogle } = await import('./auth')

beforeEach(() => {
  h.signInWithOAuth.mockReset().mockResolvedValue({ error: null })
})

describe('signInWithGoogle', () => {
  it('기본은 앱 첫 화면(/)으로 돌아온다', async () => {
    await signInWithGoogle()
    expect(h.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/` },
    })
  })

  it('돌아올 경로를 지정할 수 있다 (0단계 점검 화면은 /check)', async () => {
    await signInWithGoogle('/check')
    expect(h.signInWithOAuth.mock.calls[0]?.[0]).toMatchObject({
      options: { redirectTo: `${window.location.origin}/check` },
    })
  })
})
