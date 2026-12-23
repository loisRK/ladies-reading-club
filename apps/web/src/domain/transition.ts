// 책 상태 전이 (docs/db-schema.md 4장 + 설계 문서 5장·5.1절).
// DB RPC와 같은 규칙. 검사 순서도 RPC와 같아야 같은 실패 키가 나온다:
// active 멤버 → 책 있음 → 행동별 검사(아래 각 함수의 순서).
import { nextReceiver } from './queue'
import type { Action, BookCore, BookState, Ctx, EventType, FailKey, MemberId, Outcome } from './types'

const fail = (error: FailKey): Outcome => ({ ok: false, error })
const ok = (state: BookState, events: EventType[]): Outcome => ({ ok: true, state, events })

const withBook = (s: BookState, patch: Partial<BookCore>): BookState => ({ ...s, book: { ...s.book, ...patch } })
const without = (queue: MemberId[], m: MemberId) => queue.filter((q) => q !== m)
const hasRead = (s: BookState, m: MemberId) => Object.hasOwn(s.readers, m)

/** 완독일: 없으면 오늘. YYYY-MM-DD 문자열 비교 (시각 API 호출 없음). */
const isFuture = (finishedOn: string | undefined, ctx: Ctx) => (finishedOn ?? ctx.today) > ctx.today

export function nextState(state: BookState | null, actor: MemberId, action: Action, ctx: Ctx): Outcome {
  if (!ctx.isActive(actor)) return fail('error.notActiveMember')
  if (action.type === 'register') return register(state, action, ctx)
  if (state === null) return fail('error.notFound')

  switch (action.type) {
    case 'request':
      return request(state, actor)
    case 'cancel':
      return cancel(state, actor)
    case 'finish':
      return finish(state, actor, action.finishedOn, ctx)
    case 'reclaim':
      return reclaim(state, actor)
    case 'send':
      return send(state, actor)
    case 'receive':
      return receive(state, actor)
    case 'separate':
      return separate(state, actor, action.finishedOn, ctx)
    case 'updateFinished':
      return updateFinished(state, actor, action.finishedOn, ctx)
    case 'archive':
      return archive(state, actor)
    case 'setHolder':
      return setHolder(state, actor, action.holder, action.holderDone, ctx)
  }
}

// T1 / T2 / T2b
function register(state: BookState | null, action: Extract<Action, { type: 'register' }>, ctx: Ctx): Outcome {
  if (state !== null) return fail('error.badState')
  if (!ctx.isActive(action.owner)) return fail('error.ownerNotActive')
  const owner = action.owner
  const readers: BookState['readers'] = action.mode === 'ALREADY_READ' ? { [owner]: 'CIRCULATION' } : {}
  const other = action.holder !== undefined && action.holder !== owner ? action.holder : null
  if (other !== null) {
    // 다른 멤버가 갖고 있는 책: 그 사람이 다 읽었으면 보관 중, 아니면 읽는 중
    if (action.mode === 'READ_NOW') return fail('error.badState')
    if (!ctx.isActive(other)) return fail('error.badHolder')
    const done = action.holderDone === true
    const book: BookCore = { status: done ? 'HOLDING' : 'READING', owner, holder: other, passTo: null, isbn: action.isbn }
    return ok({ book, queue: [], readers: done ? { ...readers, [other]: 'CIRCULATION' } : readers, otherBooks: [] }, ['REGISTER'])
  }
  const book: BookCore = {
    status: action.mode === 'READ_NOW' ? 'READING' : 'AT_HOME',
    owner,
    holder: owner,
    passTo: null,
    isbn: action.isbn,
  }
  return ok({ book, queue: [], readers, otherBooks: [] }, ['REGISTER'])
}

/** 같은 ISBN의 다른 책(ARCHIVED 아님)을 읽었거나, 갖고 있거나, 대기열·pass_to에 있음. ISBN null이면 검사 안 함. */
export function busyWithSameIsbn(state: BookState, actor: MemberId): boolean {
  const isbn = state.book.isbn
  if (isbn === null) return false
  return state.otherBooks.some(
    (o) =>
      o.book.isbn === isbn &&
      o.book.status !== 'ARCHIVED' &&
      (hasRead(o, actor) || o.book.holder === actor || o.book.passTo === actor || o.queue.includes(actor)),
  )
}

// T7 / T8 / T8b / T9 / T10
function request(state: BookState, actor: MemberId): Outcome {
  const { status, holder, passTo } = state.book
  if (status === 'ARCHIVED') return fail('error.archived')
  if (hasRead(state, actor)) return fail('error.alreadyRead')
  // AT_HOME의 보유자는 주인(아직 안 읽음) → T8b로 간다
  if (actor === holder && status !== 'AT_HOME') return fail('error.isHolder')
  if (state.queue.includes(actor) || passTo === actor) return fail('error.alreadyQueued')
  if (busyWithSameIsbn(state, actor)) return fail('error.sameIsbnBusy')

  // T8b: 주인이 안 읽은 채 집에 있는 책을 직접 읽기 시작
  if (status === 'AT_HOME' && actor === holder) {
    return ok(withBook(state, { status: 'READING' }), ['REQUEST'])
  }
  const queue = [...state.queue, actor]
  // T7 / T8 / T9: 쉬는 책·집에 있는 책·반납 중인 책은 신청자에게 바로 보낼 차례
  if (status === 'HOLDING' || status === 'AT_HOME' || status === 'RETURNING') {
    return ok({ ...withBook(state, { status: 'READY_TO_PASS', passTo: actor }), queue }, ['REQUEST'])
  }
  // T10: READING / READY_TO_PASS / IN_TRANSIT는 대기열 뒤에 선다
  return ok({ ...state, queue }, ['REQUEST'])
}

/** pass_to가 빠진 뒤 재계산 (T14 / T15 / T16). pass_to의 requests 행은 지운다. */
function dropPassTo(state: BookState, actor: MemberId): BookState {
  const queue = without(state.queue, actor)
  const cleared: BookState = { ...withBook(state, { passTo: null }), queue }
  const next = nextReceiver(cleared)
  if (next !== null) return withBook(cleared, { status: 'READY_TO_PASS', passTo: next })
  const { holder, owner } = state.book
  return withBook(cleared, { status: holder === owner ? 'AT_HOME' : 'HOLDING' })
}

/**
 * 신청해서 받을 차례인 사람 (취소·따로 읽었어요 때 재계산 대상).
 * 전달 중인 반납(IN_TRANSIT인데 받을 사람이 신청 목록에 없음 = 주인에게 돌려보내는 중)은 제외.
 */
const isPassingTo = (state: BookState, actor: MemberId) =>
  state.book.passTo === actor &&
  (state.book.status === 'READY_TO_PASS' || state.book.status === 'IN_TRANSIT') &&
  state.queue.includes(actor)

/** 주인에게 돌려보내는 중인지 (반납 중, 또는 반납을 보낸 뒤 전달 중) */
export function isReturnTrip(state: BookState): boolean {
  const { status, passTo, owner } = state.book
  if (status === 'RETURNING') return true
  return status === 'IN_TRANSIT' && passTo === owner && !state.queue.includes(owner)
}

// T14~T16 (pass_to 본인) / T17 (대기열 본인)
function cancel(state: BookState, actor: MemberId): Outcome {
  if (isPassingTo(state, actor)) return ok(dropPassTo(state, actor), ['CANCEL'])
  if (state.queue.includes(actor)) return ok({ ...state, queue: without(state.queue, actor) }, ['CANCEL'])
  return fail('error.notQueued')
}

// T3 / T4 / T5
function finish(state: BookState, actor: MemberId, finishedOn: string | undefined, ctx: Ctx): Outcome {
  const { status, holder, owner } = state.book
  if (status === 'ARCHIVED') return fail('error.archived')
  if (actor !== holder) return fail('error.notHolder')
  if (status !== 'READING') return fail('error.badState')
  if (hasRead(state, actor)) return fail('error.alreadyRead')
  if (isFuture(finishedOn, ctx)) return fail('error.futureDate')

  const read: BookState = { ...state, readers: { ...state.readers, [actor]: 'CIRCULATION' } }
  const next = nextReceiver(state)
  if (next !== null) return ok(withBook(read, { status: 'READY_TO_PASS', passTo: next }), ['FINISH'])
  if (holder === owner) return ok(withBook(read, { status: 'AT_HOME' }), ['FINISH'])
  return ok(withBook(read, { status: 'HOLDING' }), ['FINISH', 'HOLD'])
}

// T6
function reclaim(state: BookState, actor: MemberId): Outcome {
  const { status, owner } = state.book
  if (status === 'ARCHIVED') return fail('error.archived')
  if (actor !== owner) return fail('error.notOwner')
  if (status !== 'HOLDING') return fail('error.badState')
  return ok(withBook(state, { status: 'RETURNING', passTo: owner }), ['RECLAIM'])
}

// T11: 보냈어요 (보유자, 보낼 차례·반납 중일 때). 받을 사람은 그대로
// 검사 순서: ARCHIVED → 보유자 아님 → 상태
function send(state: BookState, actor: MemberId): Outcome {
  const { status, holder } = state.book
  if (status === 'ARCHIVED') return fail('error.archived')
  if (actor !== holder) return fail('error.notHolder')
  if (status !== 'READY_TO_PASS' && status !== 'RETURNING') return fail('error.badState')
  return ok(withBook(state, { status: 'IN_TRANSIT' }), ['SEND'])
}

// T12 / T12b / T13 (한 권)
function receive(state: BookState, actor: MemberId): Outcome {
  const { status, passTo, owner } = state.book
  if (actor !== passTo) return fail('error.notReceiver')
  if (status !== 'READY_TO_PASS' && status !== 'RETURNING' && status !== 'IN_TRANSIT') return fail('error.badState')

  const requested = state.queue.includes(actor)
  const queue = without(state.queue, actor)
  const received: BookState = { ...withBook(state, { holder: actor, passTo: null }), queue }
  // T12 (Lois 결정 2026-12-18): 주인이 직접 신청한 게 아니고 남은 대기열이 없으면,
  // 읽었든 안 읽었든 집으로. 안 읽은 주인은 나중에 T8b로 읽기 시작한다.
  if (actor === owner && !requested && queue.length === 0) {
    return ok(withBook(received, { status: 'AT_HOME' }), ['RECEIVE'])
  }
  // T12b: 반납을 받았는데 그사이 신청한 사람이 있으면 주인이 다음 사람에게 보낼 차례
  if (actor === owner && !requested) {
    const next = nextReceiver(received)
    if (next !== null) return ok(withBook(received, { status: 'READY_TO_PASS', passTo: next }), ['RECEIVE'])
  }
  // T13 (주인이 신청해서 받은 경우 포함)
  return ok(withBook(received, { status: 'READING' }), ['RECEIVE'])
}

// T18
function separate(state: BookState, actor: MemberId, finishedOn: string | undefined, ctx: Ctx): Outcome {
  if (state.book.status === 'ARCHIVED') return fail('error.archived')
  if (hasRead(state, actor)) return fail('error.alreadyRead')
  if (actor === state.book.holder) return fail('error.isHolder')
  if (isFuture(finishedOn, ctx)) return fail('error.futureDate')

  const readers: BookState['readers'] = { ...state.readers, [actor]: 'SEPARATE' }
  // pass_to가 누르면 "취소 + 완독" → T14~16처럼 재계산
  if (isPassingTo(state, actor)) {
    return ok({ ...dropPassTo(state, actor), readers }, ['CANCEL', 'SEPARATE_READ'])
  }
  return ok({ ...state, queue: without(state.queue, actor), readers }, ['SEPARATE_READ'])
}

// 완독일 고치기: 본인 reads 행만. 책 상태는 그대로.
function updateFinished(state: BookState, actor: MemberId, finishedOn: string, ctx: Ctx): Outcome {
  if (!hasRead(state, actor)) return fail('error.notReader')
  if (isFuture(finishedOn, ctx)) return fail('error.futureDate')
  return ok(state, ['EDIT'])
}

// T19: 주인이 책을 갖고 있을 때만 (AT_HOME, 또는 주인이 보유한 READING). 대기열은 지운다.
function archive(state: BookState, actor: MemberId): Outcome {
  const { status, owner } = state.book
  if (status === 'ARCHIVED') return fail('error.archived')
  if (actor !== owner) return fail('error.notOwner')
  // 배송 중(전달·반납)이 아니면 언제든 (신청은 함께 취소)
  if (status === 'IN_TRANSIT' || status === 'RETURNING') return fail('error.badState')
  return ok({ ...withBook(state, { status: 'ARCHIVED', passTo: null }), queue: [] }, ['ARCHIVE'])
}

/**
 * 주인이 지금 가진 사람을 바로잡는다. 배송 중이면 못 함, 받을 차례인 사람(passTo)으로는 못 바꿈.
 * 새로 가진 사람이 다 읽었으면(이미 읽은 기록이 있어도) 대기열 첫 사람에게 보낼 차례, 없으면 보관(주인이면 책장).
 * 아직 읽는 중이면 READING (대기열은 그대로, 그 사람의 신청은 지움).
 */
function setHolder(state: BookState, actor: MemberId, holder: MemberId, holderDone: boolean, ctx: Ctx): Outcome {
  const { status, owner, passTo } = state.book
  if (status === 'ARCHIVED') return fail('error.archived')
  if (actor !== owner) return fail('error.notOwner')
  if (status === 'IN_TRANSIT' || status === 'RETURNING') return fail('error.badState')
  if (!ctx.isActive(holder)) return fail('error.badHolder')
  if (holder === passTo) return fail('error.badState')

  const done = holderDone || hasRead(state, holder)
  const readers: BookState['readers'] = done && !hasRead(state, holder) ? { ...state.readers, [holder]: 'CIRCULATION' } : state.readers
  const queue = without(state.queue, holder)
  const base: BookState = { ...state, readers, queue }
  if (!done) return ok(withBook(base, { holder, status: 'READING', passTo: null }), ['FORCE_TRANSFER'])
  const next = queue[0] ?? null
  if (next !== null) return ok(withBook(base, { holder, status: 'READY_TO_PASS', passTo: next }), ['FORCE_TRANSFER'])
  return ok(withBook(base, { holder, status: holder === owner ? 'AT_HOME' : 'HOLDING', passTo: null }), ['FORCE_TRANSFER'])
}
