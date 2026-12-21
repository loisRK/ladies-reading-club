import { describe, expect, it } from 'vitest'
import { en } from '../i18n/en'
import { ko } from '../i18n/ko'
import { eventSentence, type EventRow } from './eventLog'

const names: Record<string, string> = { a: '보리', b: '모모', c: '두부' }
const name = (m: string) => names[m] ?? '?'
const ev = (type: string, over: Partial<EventRow> = {}): EventRow => ({
  id: 1,
  book_id: 1,
  actor_id: 'a',
  type,
  from_id: null,
  to_id: null,
  payload: null,
  created_at: '2026-12-03T00:00:00Z',
  ...over,
})

describe('eventSentence', () => {
  it.each(['REGISTER', 'REQUEST', 'RECEIVE', 'FINISH', 'HOLD', 'RECLAIM', 'CANCEL', 'SEPARATE_READ', 'ARCHIVE'])('%s 는 event.%s 키', (type) => {
    const s = eventSentence(ev(type), name)
    expect(s.key).toBe(`event.${type}`)
    expect(ko[s.key]).toBeTruthy()
    expect(en[s.key]).toBeTruthy()
  })

  it('RECEIVE: {from} → {to}, actor 는 받은 사람', () => {
    const s = eventSentence(ev('RECEIVE', { actor_id: 'c', from_id: 'b', to_id: 'c' }), name)
    expect(s.vars).toEqual({ actor: '두부', from: '모모', to: '두부' })
  })

  it('REGISTER: to 가 주인', () => {
    expect(eventSentence(ev('REGISTER', { to_id: 'b' }), name).vars.to).toBe('모모')
  })

  it('from/to 가 없으면 빈 문자열', () => {
    expect(eventSentence(ev('FINISH'), name).vars).toEqual({ actor: '보리', from: '', to: '' })
  })

  it('EDIT: changes → info, read → finished', () => {
    expect(eventSentence(ev('EDIT', { payload: { changes: { title: 'x' } } }), name).key).toBe('event.EDIT.info')
    expect(eventSentence(ev('EDIT', { payload: { read: { finished_at: 'x' } } }), name).key).toBe('event.EDIT.finished')
  })

  it('EDIT 인데 payload 를 모르면 event.other', () => {
    expect(eventSentence(ev('EDIT'), name).key).toBe('event.other')
  })

  it('모르는 타입은 event.other', () => {
    expect(eventSentence(ev('WHATEVER'), name).key).toBe('event.other')
  })
})
