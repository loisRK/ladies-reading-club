import { FunctionsHttpError } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const invoke = vi.fn()
  return { invoke, client: { functions: { invoke } } as { functions: { invoke: typeof invoke } } | null }
})
vi.mock('./supabase', () => ({
  get supabase() {
    return h.client
  },
}))

const { callFunction } = await import('./functions')

beforeEach(() => {
  h.invoke.mockReset()
  h.client = { functions: { invoke: h.invoke } }
})

describe('callFunction', () => {
  it('2xx 면 data 를 돌려준다', async () => {
    h.invoke.mockResolvedValue({ data: { sent: 1 }, error: null })
    await expect(callFunction('send-push', { kind: 'test' })).resolves.toEqual({ ok: true, data: { sent: 1 } })
    expect(h.invoke).toHaveBeenCalledWith('send-push', { body: { kind: 'test' } })
  })

  it('FunctionsHttpError 면 상태 코드와 본문의 error 를 읽는다', async () => {
    const error = new FunctionsHttpError(new Response('{"error":"upstream"}', { status: 502 }))
    h.invoke.mockResolvedValue({ data: null, error })
    await expect(callFunction('book-search', {})).resolves.toEqual({ ok: false, status: 502, code: 'upstream' })
  })

  it('본문이 JSON 이 아니면 code 는 unknown', async () => {
    const error = new FunctionsHttpError(new Response('Internal Server Error', { status: 500 }))
    h.invoke.mockResolvedValue({ data: null, error })
    await expect(callFunction('book-search', {})).resolves.toEqual({ ok: false, status: 500, code: 'unknown' })
  })

  it('invoke 가 예외를 던지면 network', async () => {
    h.invoke.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(callFunction('book-search', {})).resolves.toEqual({ ok: false, status: 0, code: 'network' })
  })

  it('HttpError 가 아닌 오류(Fetch/Relay)는 network', async () => {
    h.invoke.mockResolvedValue({ data: null, error: new Error('relay') })
    await expect(callFunction('book-search', {})).resolves.toEqual({ ok: false, status: 0, code: 'network' })
  })

  it('supabase 가 null 이면 config_missing', async () => {
    h.client = null
    await expect(callFunction('book-search', {})).resolves.toEqual({ ok: false, status: 0, code: 'config_missing' })
    expect(h.invoke).not.toHaveBeenCalled()
  })
})
