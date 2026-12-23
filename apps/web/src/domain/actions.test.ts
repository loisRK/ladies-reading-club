import { describe, expect, it } from 'vitest'
import { availableActions, type UiAction } from './actions'
import rawScenarios from './scenarios/book-transitions.json'
import { nextState } from './transition'
import type { BookCore, BookState, Ctx, MemberId, ReadVia } from './types'

type ScenarioBook = { key: string; book: BookCore; queue: MemberId[]; readers: Record<MemberId, ReadVia> }
type Given = { book: BookCore | null; queue: MemberId[]; readers: Record<MemberId, ReadVia>; otherBooks?: ScenarioBook[] }
type File = { members: { active: MemberId[]; pending: MemberId[] }; scenarios: { id: string; given: Given }[] }
const data = rawScenarios as unknown as File
const ctx: Ctx = { today: '2026-12-18', isActive: (m) => data.members.active.includes(m) }

const mk = (status: BookCore['status'], o: Partial<BookCore> & { queue?: MemberId[]; readers?: MemberId[] } = {}): BookState => ({
  book: { status, owner: '보리', holder: '보리', passTo: null, isbn: 'A', ...o },
  queue: o.queue ?? [],
  readers: Object.fromEntries((o.readers ?? []).map((m) => [m, 'CIRCULATION' as const])),
  otherBooks: [],
})
const act = (s: BookState, me: MemberId) => availableActions(s, me, ctx)

describe('availableActions 표 (db-schema 5장 + 스펙)', () => {
  it('보유자 READING → 다 읽었어요', () => {
    expect(act(mk('READING', { holder: '모모', readers: ['보리'] }), '모모').primary).toEqual(['finish'])
  })
  it('주인이 READ_NOW로 읽는 중 → finish, more에 edit·archive', () => {
    const v = act(mk('READING'), '보리')
    expect(v.primary).toEqual(['finish'])
    expect(v.more).toEqual(['edit', 'archive'])
  })
  it('보유자 READY_TO_PASS → [보냈어요] + 안내 toSend', () => {
    const v = act(mk('READY_TO_PASS', { holder: '모모', passTo: '두부', queue: ['두부'], readers: ['모모'] }), '모모')
    expect(v.primary).toEqual(['send'])
    expect(v.note).toBe('toSend')
  })
  it('보유자 RETURNING → [보냈어요] + toReturn', () => {
    const v = act(mk('RETURNING', { holder: '모모', passTo: '보리', readers: ['모모'] }), '모모')
    expect(v.primary).toEqual(['send'])
    expect(v.note).toBe('toReturn')
  })
  it('보유자 IN_TRANSIT → 버튼 없음, 안내 sent', () => {
    const v = act(mk('IN_TRANSIT', { holder: '모모', passTo: '두부', queue: ['두부'], readers: ['모모'] }), '모모')
    expect(v.primary).toEqual([])
    expect(v.note).toBe('sent')
  })
  it('IN_TRANSIT 받을 사람 → receive, 더보기에 cancel', () => {
    const v = act(mk('IN_TRANSIT', { holder: '모모', passTo: '두부', queue: ['두부'], readers: ['모모'] }), '두부')
    expect(v.primary).toEqual(['receive'])
    expect(v.more).toContain('cancel')
  })
  it('전달 중인 반납: 주인 → receive, 취소 없음', () => {
    const v = act(mk('IN_TRANSIT', { holder: '모모', passTo: '보리', readers: ['모모'] }), '보리')
    expect(v.primary).toEqual(['receive'])
    expect(v.more).not.toContain('cancel')
  })
  it('받을 사람 → receive (취소는 더보기)', () => {
    const v = act(mk('READY_TO_PASS', { holder: '모모', passTo: '두부', queue: ['두부'], readers: ['모모'] }), '두부')
    expect(v.primary).toEqual(['receive'])
    expect(v.more).toContain('cancel')
  })
  it('RETURNING: 주인이 받을 사람 → receive, 보유자 → toReturn', () => {
    const s = mk('RETURNING', { holder: '모모', passTo: '보리', readers: ['모모'] })
    expect(act(s, '보리').primary).toEqual(['receive'])
    expect(act(s, '모모').note).toBe('toReturn')
  })
  it('HOLDING 보유자 → holding, 주인 → reclaim', () => {
    const s = mk('HOLDING', { holder: '모모', readers: ['보리', '모모'] })
    expect(act(s, '모모')).toMatchObject({ primary: [], note: 'holding' })
    expect(act(s, '보리').primary).toEqual(['reclaim'])
  })
  it('HOLDING: 안 읽은 멤버 → request, more에 separate', () => {
    const v = act(mk('HOLDING', { holder: '모모', readers: ['보리', '모모'] }), '두부')
    expect(v.primary).toEqual(['request'])
    expect(v.more).toEqual(['separate'])
  })
  it('대기 중(pass_to 아님) READING → cancel', () => {
    const v = act(mk('READING', { holder: '모모', queue: ['두부'], readers: ['보리'] }), '두부')
    expect(v.primary).toEqual(['cancel'])
  })
  it('LEND_FIRST로 AT_HOME인 책의 주인 → request (T8b)', () => {
    const v = act(mk('AT_HOME'), '보리')
    expect(v.primary).toEqual(['request'])
    expect(v.more).toEqual(['edit', 'archive'])
  })
  it('이미 읽은 멤버 → 버튼 없음, readDone', () => {
    expect(act(mk('AT_HOME', { readers: ['보리', '모모'] }), '모모')).toMatchObject({ primary: [], more: [], note: 'readDone' })
  })
  it('직접 입력해서 ISBN 없는 책: 주인 more에 findInfo (edit 바로 뒤), 남은 없음', () => {
    expect(act(mk('READING', { isbn: null }), '보리').more).toEqual(['edit', 'findInfo', 'archive'])
    expect(act(mk('READING', { isbn: null, holder: '모모', owner: '보리' }), '모모').more).not.toContain('findInfo')
    expect(act(mk('ARCHIVED', { isbn: null }), '보리').more).toEqual([])
  })
  it('주인이 안 갖고 있으면 archive 없음, edit만', () => {
    const v = act(mk('READING', { holder: '모모', readers: ['보리'] }), '보리')
    expect(v.more).toEqual(['edit'])
  })
  it('ARCHIVED는 주인도 버튼 없음', () => {
    expect(act(mk('ARCHIVED', { readers: ['보리'] }), '보리').primary).toEqual([])
  })
  it('같은 ISBN을 이미 진행 중이면 request 숨김', () => {
    const s = mk('AT_HOME', { readers: ['보리'] })
    s.otherBooks = [{ ...mk('READING', { holder: '모모' }), queue: ['두부'] }]
    expect(act(s, '두부').primary).toEqual([])
  })
  it('active 아닌 멤버 → 아무것도 없음', () => {
    expect(act(mk('AT_HOME', { readers: ['보리'] }), '밤톨')).toEqual({ primary: [], more: [], note: null })
  })
})

describe('버튼과 nextState 일치', () => {
  const members = [...data.members.active, ...data.members.pending]
  const cases = data.scenarios.filter((s) => s.given.book !== null)
  it.each(cases.map((s) => [s.id, s] as const))('%s: 내놓은 행동은 nextState에서 실패하지 않음', (_id, sc) => {
    const g = sc.given
    const state: BookState = {
      book: g.book as BookCore,
      queue: g.queue,
      readers: g.readers,
      otherBooks: (g.otherBooks ?? []).map((o) => ({ book: o.book, queue: o.queue, readers: o.readers, otherBooks: [] })),
    }
    for (const me of members) {
      const v = availableActions(state, me, ctx)
      for (const a of [...v.primary, ...v.more] as UiAction[]) {
        if (a === 'edit' || a === 'findInfo') continue
        const out = nextState(state, me, { type: a }, ctx)
        expect(out.ok, `${sc.id} ${me} ${a}`).toBe(true)
      }
    }
  })
})
