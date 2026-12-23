// 기록(events) 한 줄 문장. 키와 변수만 돌려주고 t()·날짜 표시는 화면이 한다.
import type { MessageKey } from '../i18n'
import { withSubject } from '../i18n/particle'
import type { Database } from '../lib/database.types'
import type { MemberId } from './types'

export type EventRow = Database['public']['Tables']['events']['Row']

const KNOWN = ['REGISTER', 'REQUEST', 'RECEIVE', 'FINISH', 'HOLD', 'RECLAIM', 'SEND', 'CANCEL', 'SEPARATE_READ', 'ARCHIVE', 'FORCE_TRANSFER'] as const

function hasKey(p: EventRow['payload'], k: string): boolean {
  return typeof p === 'object' && p !== null && !Array.isArray(p) && Object.hasOwn(p, k)
}

export function eventSentence(
  e: EventRow,
  name: (m: MemberId) => string,
): { key: MessageKey; vars: Record<string, string> } {
  const vars = {
    actor: name(e.actor_id),
    from: e.from_id ? name(e.from_id) : '',
    to: e.to_id ? name(e.to_id) : '',
    // 한국어 주격 조사(이/가)가 붙은 이름. 영어 문구는 쓰지 않는다.
    actorSubj: withSubject(name(e.actor_id)),
    toSubj: e.to_id ? withSubject(name(e.to_id)) : '',
  }
  if (e.type === 'EDIT') {
    if (hasKey(e.payload, 'changes')) return { key: 'event.EDIT.info', vars }
    if (hasKey(e.payload, 'read')) return { key: 'event.EDIT.finished', vars }
    return { key: 'event.other', vars }
  }
  if (e.type === 'REGISTER' && e.to_id === e.actor_id) return { key: 'event.REGISTER.self', vars }
  if ((KNOWN as readonly string[]).includes(e.type)) return { key: `event.${e.type as (typeof KNOWN)[number]}`, vars }
  return { key: 'event.other', vars }
}
