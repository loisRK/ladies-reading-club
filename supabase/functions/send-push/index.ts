import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'
import { type PushLocale, pushText } from '../_shared/push-i18n.ts'
import { classifyPushResponse, parseSendPushRequest } from '../_shared/push-result.ts'

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

type SubRow = { id: string; endpoint: string; p256dh: string; auth: string }

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { status: 200, headers: CORS })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    return json(400, { error: 'bad_request' })
  }
  const parsed = parseSendPushRequest(raw)
  if (!parsed) return json(400, { error: 'bad_request' })

  const url = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const vapidPublic = Deno.env.get('VAPID_PUBLIC_KEY')
  const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY')
  const vapidSubject = Deno.env.get('VAPID_SUBJECT')
  if (!url || !anonKey || !serviceKey || !vapidPublic || !vapidPrivate || !vapidSubject) {
    return json(500, { error: 'server_misconfigured' })
  }

  // 호출자 JWT로 만든 클라이언트: RLS가 본인 행만 보여준다.
  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  })
  const { data: userData, error: userErr } = await userClient.auth.getUser()
  if (userErr || !userData.user) return json(401, { error: 'unauthorized' })
  const uid = userData.user.id

  const { data: member } = await userClient.from('members').select('locale').eq('id', uid).maybeSingle()
  const locale: PushLocale = member?.locale === 'en' ? 'en' : 'ko'

  const { data: subs, error: subsErr } = await userClient
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('member_id', uid)
  if (subsErr) return json(500, { error: 'server_error' })
  const rows: SubRow[] = subs ?? []

  if (parsed.delaySeconds > 0) await new Promise((r) => setTimeout(r, parsed.delaySeconds * 1000))
  if (rows.length === 0) return json(200, { sent: 0, removed: 0, failed: 0 })

  try {
    webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate)
  } catch {
    return json(500, { error: 'server_misconfigured' })
  }
  const { title, body } = pushText(parsed.kind, locale)
  const payload = JSON.stringify({ title, body, url: '/check?from=push', badge: 1 })

  const okIds: string[] = []
  const goneIds: string[] = []
  let failed = 0
  await Promise.all(rows.map(async (s) => {
    let status: number
    try {
      const res = await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        payload,
        { TTL: 3600, urgency: 'high' },
      )
      status = res.statusCode
    } catch (e) {
      status = typeof (e as { statusCode?: unknown }).statusCode === 'number'
        ? (e as { statusCode: number }).statusCode
        : 0
    }
    const kind = classifyPushResponse(status)
    if (kind === 'ok') okIds.push(s.id)
    else if (kind === 'gone') goneIds.push(s.id)
    else {
      failed++
      console.warn('push failed', status)
    }
  }))

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } })
  let removed = goneIds.length
  if (goneIds.length) {
    const { error } = await admin.from('push_subscriptions').delete().in('id', goneIds)
    if (error) {
      removed = 0
      console.error('cleanup failed', error.code)
    }
  }
  if (okIds.length) {
    const { error } = await admin.from('push_subscriptions')
      .update({ last_ok_at: new Date().toISOString() }).in('id', okIds)
    if (error) console.error('cleanup failed', error.code)
  }
  return json(200, { sent: okIds.length, removed, failed })
})
