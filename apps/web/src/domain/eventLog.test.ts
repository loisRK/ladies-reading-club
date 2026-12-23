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
  it.each(['REGISTER', 'REQUEST', 'RECEIVE', 'FINISH', 'HOLD', 'RECLAIM', 'SEND', 'CANCEL', 'SEPARATE_READ', 'ARCHIVE'])('%s 는 event.%s 키', (type) => {
    const s = eventSentence(ev(type), name)
    expect(s.key).toBe(`event.${type}`)
    expect(ko[s.key]).toBeTruthy()
    expect(en[s.key]).toBeTruthy()
  })

  it('RECEIVE: {from} → {to}, actor 는 받은 사람', () => {
    const s = eventSentence(ev('RECEIVE', { actor_id: 'c', from_id: 'b', to_id: 'c' }), name)
    expect(s.vars).toEqual({ actor: '두부', from: '모모', to: '두부', actorSubj: '두부가', toSubj: '두부가' })
  })

  it('FORCE_TRANSFER: 가진 사람 바꿈, to 가 새로 가진 사람', () => {
    const s = eventSentence(ev('FORCE_TRANSFER', { to_id: 'b' }), name)
    expect(s.key).toBe('event.FORCE_TRANSFER')
    expect(s.vars.to).toBe('모모')
  })

  it('REGISTER: to 가 주인', () => {
    expect(eventSentence(ev('REGISTER', { to_id: 'b' }), name).vars.to).toBe('모모')
  })

  it('주격 조사는 받침에 따라 (밤톨이)', () => {
    const n = (m: string) => (m === 'a' ? '밤톨' : '보리')
    expect(eventSentence(ev('FINISH'), n).vars.actorSubj).toBe('밤톨이')
  })

  it('REGISTER: 주인 본인이 등록하면 event.REGISTER.self', () => {
    const s = eventSentence(ev('REGISTER', { actor_id: 'a', to_id: 'a' }), name)
    expect(s.key).toBe('event.REGISTER.self')
    expect(ko[s.key]).toBeTruthy()
    expect(en[s.key]).toBeTruthy()
    expect(eventSentence(ev('REGISTER', { actor_id: 'a', to_id: 'b' }), name).key).toBe('event.REGISTER')
  })

  it('from/to 가 없으면 빈 문자열', () => {
    expect(eventSentence(ev('FINISH'), name).vars).toEqual({ actor: '보리', from: '', to: '', actorSubj: '보리가', toSubj: '' })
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
