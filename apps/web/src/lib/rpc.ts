import { FAIL_KEYS, type FailKey } from '../domain/types'
import type { Database } from './database.types'
import { supabase } from './supabase'

type Functions = Database['public']['Functions']

export type RpcErrorKey = FailKey | 'error.unknown'

/** 화면에는 `t(err.key)` 로 보여 준다. */
export class RpcError extends Error {
  readonly key: RpcErrorKey
  constructor(key: RpcErrorKey) {
    super(key)
    this.name = 'RpcError'
    this.key = key
  }
}

type PgError = { code?: string; message?: string }

const failKeys: readonly string[] = FAIL_KEYS

export function toRpcError(e: PgError | null | undefined): RpcError {
  const key =
    e?.code === 'P0001' && e.message !== undefined && failKeys.includes(e.message)
      ? (e.message as FailKey)
      : 'error.unknown'
  return new RpcError(key)
}

export function client() {
  if (!supabase) throw new RpcError('error.unknown')
  return supabase
}

export async function callRpc<N extends keyof Functions>(name: N, args?: Functions[N]['Args']): Promise<Functions[N]['Returns']> {
  const c = client()
  const { data, error } = args === undefined ? await c.rpc(name as never) : await c.rpc(name as never, args as never)
  if (error) throw toRpcError(error)
  return data as Functions[N]['Returns']
}

/** 어떤 예외가 나도 RpcError 로 바꿔 던진다. */
export async function guard<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (e) {
    throw e instanceof RpcError ? e : new RpcError('error.unknown')
  }
}
