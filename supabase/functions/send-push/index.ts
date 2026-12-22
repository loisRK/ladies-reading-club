import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'
import { CORS, json } from '../_shared/http.ts'
import { badgeField, type OutboxKind, outboxResult, outboxUrl, secretMatches } from '../_shared/outbox.ts'
import { type PushLocale, pushText } from '../_shared/push-i18n.ts'
import { classifyPushResponse, parseSendPushRequest } from '../_shared/push-result.ts'

type SubRow = { id: string; endpoint: string; p256dh: string; auth: string }

type Counts = { ok: number; gone: number; failed: number; subs: number }
const makeAdmin = (url: string, key: string) => createClient(url, key, { auth: { persistSession: false } })
type Admin = ReturnType<typeof makeAdmin>

// 구독 행들에 보내고, 만료(404/410) 구독은 지우고, 성공 시각을 기록한다. endpoint는 로그에 남기지 않는다.
async function deliver(admin: Admin, rows: SubRow[], payload: string): Promise<Counts & { removed: number }> {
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
  return { ok: okIds.length, gone: goneIds.length, failed, subs: rows.length, removed }
}

function stringParams(v: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
    for (const [k, val] of Object.entries(v)) if (typeof val === 'string') out[k] = val
  }
  return out
}

// 받을 책 수(앱 아이콘 배지). 실패하면 null — 배지는 건드리지 않고 알림은 보낸다.
async function countIncoming(admin: Admin, memberId: string): Promise<number | null> {
  try {
    const { data, error } = await admin.rpc('incoming_count', { p_member: memberId })
    if (error) {
      console.warn('badge count failed', error.code)
      return null
    }
    return typeof data === 'number' ? data : null
  } catch {
    console.warn('badge count failed')
    return null
  }
}

async function handleOutbox(outboxId: number, req: Request): Promise<Response> {
  const secret = Deno.env.get('OUTBOX_SECRET')
  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const vapidPublic = Deno.env.get('VAPID_PUBLIC_KEY')
  const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY')
  const vapidSubject = Deno.env.get('VAPID_SUBJECT')
  if (!secret || !url || !serviceKey || !vapidPublic || !vapidPrivate || !vapidSubject) {
    return json(500, { error: 'server_misconfigured' })
  }
  if (!secretMatches(req.headers.get('x-outbox-secret'), secret)) return json(401, { error: 'unauthorized' })

  const admin = makeAdmin(url, serviceKey)
  const { data: claimed, error: claimErr } = await admin.rpc('claim_outbox', { p_id: outboxId })
  if (claimErr) return json(500, { error: 'server_error' })
  const row = claimed?.[0]
  if (!row) return json(200, { skipped: true })

  const finish = async (status: 'sent' | 'skipped' | 'failed', error: string | null) => {
    const { error: e } = await admin.rpc('finish_outbox', { p_id: outboxId, p_status: status, p_error: error })
    if (e) console.error('finish_outbox failed', e.code)
  }

  try {
    const kind = row.kind as OutboxKind
    const { data: member } = await admin.from('members').select('locale').eq('id', row.recipient_id).maybeSingle()
    const locale: PushLocale = member?.locale === 'en' ? 'en' : 'ko'
    const { data: subs, error: subsErr } = await admin
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('member_id', row.recipient_id)
    if (subsErr) throw new Error('subs_query')
    const rows: SubRow[] = subs ?? []

    let counts: Counts = { ok: 0, gone: 0, failed: 0, subs: 0 }
    if (rows.length > 0) {
      webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate)
      const { title, body } = pushText(kind, locale, stringParams(row.params))
      const payload = JSON.stringify({
        title,
        body,
        url: outboxUrl(kind, stringParams(row.params)),
        ...badgeField(await countIncoming(admin, row.recipient_id)),
      })
      counts = await deliver(admin, rows, payload)
    }
    const result = outboxResult(counts)
    await finish(result.status, result.error)
    return json(200, { status: result.status })
  } catch {
    await finish('failed', 'exception')
    return json(500, { error: 'server_error' })
  }
}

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
  if ('outboxId' in parsed) return await handleOutbox(parsed.outboxId, req)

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
  const admin = makeAdmin(url, serviceKey)
  const payload = JSON.stringify({
    title,
    body,
    url: '/check?from=push',
    ...badgeField(await countIncoming(admin, uid)),
  })
  const r = await deliver(admin, rows, payload)
  return json(200, { sent: r.ok, removed: r.removed, failed: r.failed })
})
