import { currentLocale } from '../i18n'
import { supabase } from './supabase'

export type SessionInfo = { loggedIn: boolean; email: string | null }

/** 리다이렉트 방식(팝업 아님). C1: 홈 화면 앱으로 돌아오는지 시험한다. */
/** returnPath: 로그인 뒤 돌아올 앱 안 경로. 기본은 첫 화면. */
export async function signInWithGoogle(returnPath: string = '/'): Promise<void> {
  if (!supabase) throw new Error('config_missing')
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${window.location.origin}${returnPath}` },
  })
  if (error) throw error
}

export async function sendEmailCode(email: string): Promise<void> {
  if (!supabase) throw new Error('config_missing')
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true, data: { locale: currentLocale() } },
  })
  if (error) throw error
}

/** 틀린 코드·만료·기타 인증 오류는 모두 wrong_or_expired 로 본다. */
export async function verifyEmailCode(email: string, code: string): Promise<'ok' | 'wrong_or_expired'> {
  if (!supabase) throw new Error('config_missing')
  const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' })
  return error ? 'wrong_or_expired' : 'ok'
}

export async function signOut(): Promise<void> {
  if (!supabase) return
  await supabase.auth.signOut()
}

/** 현재 세션을 바로 한 번 알리고, 바뀔 때마다 다시 알린다. 해제 함수를 돌려준다. */
export function watchSession(cb: (s: SessionInfo) => void): () => void {
  if (!supabase) {
    cb({ loggedIn: false, email: null })
    return () => {}
  }
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    cb({ loggedIn: session !== null, email: session?.user.email ?? null })
  })
  return () => data.subscription.unsubscribe()
}

export async function currentUserId(): Promise<string | null> {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session?.user.id ?? null
}

/** 진입 시: locale 을 폰 언어로, 홈 화면 앱이면 installed_at 을 처음 한 번만 채운다. */
export async function syncMemberOnEnter(standalone: boolean): Promise<void> {
  const id = await currentUserId()
  if (!supabase || !id) return
  const { error } = await supabase.from('members').update({ locale: currentLocale() }).eq('id', id)
  if (error) throw error
  if (standalone) {
    const res = await supabase
      .from('members')
      .update({ installed_at: new Date().toISOString() })
      .eq('id', id)
      .is('installed_at', null)
    if (res.error) throw res.error
  }
}

/** [받았어요] 버튼: 테스트 알림을 실제로 받았다고 기록한다. */
export async function markPushReceived(): Promise<void> {
  const id = await currentUserId()
  if (!supabase || !id) throw new Error('needs_login')
  const { error } = await supabase
    .from('members')
    .update({ push_tested_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw error
}
