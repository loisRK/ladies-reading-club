export function classifyPushResponse(status: number): 'ok' | 'gone' | 'failed' {
  if (status >= 200 && status < 300) return 'ok'
  if (status === 404 || status === 410) return 'gone'
  return 'failed'
}

export type SendPushRequest = { kind: 'test'; delaySeconds: 0 | 10 }

export function parseSendPushRequest(body: unknown): SendPushRequest | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
  const { kind, delaySeconds } = body as Record<string, unknown>
  if (kind !== 'test') return null
  if (delaySeconds === undefined || delaySeconds === 0) return { kind, delaySeconds: 0 }
  if (delaySeconds === 10) return { kind, delaySeconds: 10 }
  return null
}
