import { describe, expect, it } from 'vitest'
import { en } from '../i18n/en'
import { ko } from '../i18n/ko'
import rawScenarios from './scenarios/book-transitions.json'
import { nextState } from './transition'
import {
  FAIL_KEYS,
  type Action,
  type BookCore,
  type BookState,
  type Ctx,
  type EventType,
  type MemberId,
  type ReadVia,
  type RegisterMode,
} from './types'

// 시나리오 JSON 모양 (scenario-format.md). JSON import 타입은 넓어서 여기서 좁힌다.
type ScenarioBook = {
  key: string
  book: BookCore
  queue: MemberId[]
  readers: Record<MemberId, ReadVia>
}
type ScenarioAction =
  | { type: 'register'; owner: MemberId; mode: RegisterMode; isbn: string | null; title: string }
  | { type: 'request' | 'cancel' | 'reclaim' | 'archive' }
  | { type: 'finish' | 'separate'; finishedOn?: string }
  | { type: 'updateFinished'; finishedOn: string }
  | { type: 'receive' | 'send'; books: string[] }
type Scenario = {
  id: string
  given: {
    book: BookCore | null
    queue: MemberId[]
    readers: Record<MemberId, ReadVia>
    otherBooks?: ScenarioBook[]
  }
  actor: MemberId
  action: ScenarioAction
  expect:
    | { error: string }
    | {
        book: Partial<BookCore>
        queue: MemberId[]
        readers: Record<MemberId, ReadVia>
        events: EventType[]
      }
}
type ScenarioFile = { members: { active: MemberId[]; pending: MemberId[] }; scenarios: Scenario[] }

// JSON import는 문자열 리터럴을 string으로 넓혀 추론하므로 unknown을 거쳐 좁힌다.
const data = rawScenarios as unknown as ScenarioFile
const scenarios = data.scenarios

const ctx: Ctx = {
  today: '2026-12-18',
  isActive: (m) => data.members.active.includes(m),
}

function toState(given: Scenario['given']): BookState | null {
  if (given.book === null) return null
  return {
    book: given.book,
    queue: given.queue,
    readers: given.readers,
    otherBooks: (given.otherBooks ?? []).map((o) => ({
      book: o.book,
      queue: o.queue,
      readers: o.readers,
      otherBooks: [],
    })),
  }
}

function toAction(a: ScenarioAction): Action {
  // receive: TS nextState는 한 권만 다룬다. books=["self"]만 여기까지 온다.
  if (a.type === 'receive') return { type: 'receive' }
  if (a.type === 'send') return { type: 'send' }
  return a
}

// 여러 권 받기(books 길이 > 1)는 DB 전용 시나리오다. mark_received RPC가 권별로
// 같은 규칙을 반복하고 "하나라도 실패하면 전부 취소"를 검사하는데, TS nextState는
// 한 권만 다루므로 vitest에서는 건너뛴다 (pgTAP 생성기가 검사).
const isDbOnly = (s: Scenario) => (s.action.type === 'receive' || s.action.type === 'send') && s.action.books.length > 1
const tsScenarios = scenarios.filter((s) => !isDbOnly(s))

describe('nextState — 시나리오 표', () => {
  it.each(tsScenarios.map((s) => [s.id, s] as const))('%s', (_id, s) => {
    const result = nextState(toState(s.given), s.actor, toAction(s.action), ctx)
    if ('error' in s.expect) {
      expect(result).toEqual({ ok: false, error: s.expect.error })
      return
    }
    if (!result.ok) throw new Error(`실패하면 안 됨: ${result.error}`)
    expect(result.state.book).toMatchObject(s.expect.book)
    expect(result.state.queue).toEqual(s.expect.queue)
    expect(result.state.readers).toEqual(s.expect.readers)
    expect(result.events).toEqual(s.expect.events)
  })
})

describe('시나리오 표 자체', () => {
  const ids = scenarios.map((s) => s.id)

  it('id가 고유하다', () => {
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('필수 시나리오가 모두 있다', () => {
    const required = [
      'T1', 'T2', 'T2b', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T8b', 'T9', 'T10',
      'T11', 'T11-return', 'T11-multi', 'T12b-return-with-queue', 'deny-cancel-return-in-transit',
      'deny-send-notHolder', 'deny-pending-send',
      'T12', 'T12-owner-unread', 'T13', 'T14', 'T14-skip-self', 'T15', 'T16', 'T17',
      'T18', 'T18-as-passTo', 'T19', 'T6-then-T12', 'T12-owner-requested', 'isbn-null-not-same',
      'deny-request-alreadyRead', 'deny-request-holder', 'deny-request-alreadyQueued',
      'deny-request-alreadyPassTo', 'deny-request-archived', 'deny-request-sameIsbn-read',
      'deny-request-sameIsbn-holder', 'deny-request-sameIsbn-queued', 'deny-request-sameIsbn-passTo',
      'deny-finish-notHolder', 'deny-receive-notReceiver', 'deny-reclaim-notOwner',
      'deny-reclaim-notHolding', 'deny-separate-isHolder', 'deny-finish-futureDate',
      'deny-updateFinished-notReader', 'deny-archive-notOwner', 'T19-friend-has-it', 'T19-passing', 'deny-archive-in-transit',
      'R-holder-done', 'R-holder-reading', 'deny-register-holder-read-now', 'deny-register-holder-pending',
      'H-requested-to-reader', 'H-requested-to-reading', 'H-back-to-owner', 'deny-holder-notOwner',
      'deny-holder-in-transit', 'deny-holder-is-passTo', 'deny-holder-pending',
      'deny-register-ownerNotActive',
      'deny-pending-register', 'deny-pending-request', 'deny-pending-cancel',
      'deny-pending-finish', 'deny-pending-reclaim', 'deny-pending-receive',
      'deny-pending-separate', 'deny-pending-updateFinished', 'deny-pending-archive',
    ]
    expect(required.filter((id) => !ids.includes(id))).toEqual([])
  })

  it('여러 권 받기 DB 전용 시나리오가 성공·실패 하나씩 있다', () => {
    const multi = scenarios.filter(isDbOnly)
    expect(multi.some((s) => 'error' in s.expect)).toBe(true)
    expect(multi.some((s) => !('error' in s.expect))).toBe(true)
  })

  it('밤톨은 pending이다', () => {
    expect(data.members.pending).toContain('밤톨')
    expect(data.members.active).not.toContain('밤톨')
  })

  it('실패 키는 모두 FAIL_KEYS 안에 있다', () => {
    const used = scenarios.flatMap((s) => ('error' in s.expect ? [s.expect.error] : []))
    const known: readonly string[] = FAIL_KEYS
    expect(used.filter((k) => !known.includes(k))).toEqual([])
  })
})

describe('nextState — 표 밖 경우', () => {
  const reading: BookState = {
    book: { status: 'READING', owner: '보리', holder: '모모', passTo: null, isbn: 'A' },
    queue: [],
    readers: {},
    otherBooks: [],
  }

  it('책이 없으면 error.notFound', () => {
    expect(nextState(null, '모모', { type: 'finish' }, ctx)).toEqual({ ok: false, error: 'error.notFound' })
  })

  it('이미 있는 책에 register 하면 error.badState', () => {
    const action: Action = { type: 'register', owner: '보리', mode: 'READ_NOW', isbn: 'A', title: '봄날의 책' }
    expect(nextState(reading, '보리', action, ctx)).toEqual({ ok: false, error: 'error.badState' })
  })

  it('오늘 날짜 완독은 허용', () => {
    const result = nextState(reading, '모모', { type: 'finish', finishedOn: ctx.today }, ctx)
    expect(result.ok).toBe(true)
  })

  it('입력 상태를 바꾸지 않는다', () => {
    const given: BookState = structuredClone({ ...reading, queue: ['두부', '콩이'] })
    const before = structuredClone(given)
    nextState(given, '모모', { type: 'finish' }, ctx)
    nextState(given, '콩이', { type: 'cancel' }, ctx)
    expect(given).toEqual(before)
  })
})

describe('실패 키 문구', () => {
  it.each(FAIL_KEYS.map((k) => [k]))('%s 가 ko·en 사전에 있다', (key) => {
    expect(ko[key]).toBeTruthy()
    expect(en[key]).toBeTruthy()
  })
})
