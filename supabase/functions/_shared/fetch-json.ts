export type Fetched = { ok: true; raw: unknown } | { ok: false; detail: string }

// URL(키 포함)은 응답·로그에 절대 넣지 않는다.
export async function getJson(url: URL): Promise<Fetched> {
  let res: Response
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(8000) })
  } catch (e) {
    return { ok: false, detail: e instanceof DOMException && e.name === 'TimeoutError' ? 'timeout' : 'network' }
  }
  if (!res.ok) return { ok: false, detail: `http_${res.status}` }
  try {
    return { ok: true, raw: await res.json() }
  } catch {
    return { ok: false, detail: 'invalid_json' }
  }
}
