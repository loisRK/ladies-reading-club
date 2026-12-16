import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

// 브라우저 번들에 들어가는 값은 이 세 개뿐이다 (모두 공개해도 되는 값).
export const env = {
  url: import.meta.env.VITE_SUPABASE_URL ?? '',
  anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '',
  vapidPublicKey: import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '',
}

/** 비어 있는 환경변수 이름. 비어 있으면 페이지는 뜨되 해당 기능을 끈다. */
export const missingConfig: string[] = [
  env.url ? null : 'VITE_SUPABASE_URL',
  env.anonKey ? null : 'VITE_SUPABASE_ANON_KEY',
  env.vapidPublicKey ? null : 'VITE_VAPID_PUBLIC_KEY',
].filter((name): name is string => name !== null)

/** URL·anon 키가 없으면 null (createClient 는 빈 URL 에서 예외를 던진다). */
export const supabase: SupabaseClient<Database> | null =
  env.url && env.anonKey ? createClient<Database>(env.url, env.anonKey) : null
