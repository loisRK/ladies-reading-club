import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type FnResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string }

/**
 * Edge Function 호출. 2xx 가 아니면 상태 코드와 본문의 error 값을 돌려준다.
 * status 0 은 설정 없음(config_missing) 또는 네트워크 실패(network).
 */
export async function callFunction<T>(name: string, body: unknown): Promise<FnResult<T>> {
  if (!supabase) return { ok: false, status: 0, code: 'config_missing' }
  let data: T | null
  let error: unknown
  try {
    ;({ data, error } = await supabase.functions.invoke<T>(name, { body: body as Record<string, unknown> }))
  } catch {
    return { ok: false, status: 0, code: 'network' }
  }
  if (!error) return { ok: true, data: data as T }
  if (error instanceof FunctionsHttpError) {
    const res = error.context as Response
    let code = 'unknown'
    try {
      const parsed: unknown = await res.json()
      if (typeof parsed === 'object' && parsed !== null && 'error' in parsed) {
        code = String((parsed as { error: unknown }).error)
      }
    } catch {
      // 본문이 JSON 이 아니면 code 는 unknown
    }
    return { ok: false, status: res.status, code }
  }
  return { ok: false, status: 0, code: 'network' }
}
