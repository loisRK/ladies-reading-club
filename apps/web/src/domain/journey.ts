// 책 상세의 여정 = 읽은 사람 순서 (설계 5.5-4). library만으로 계산.
import type { LibraryBook } from './library'
import type { MemberId } from './types'

export type Journey = {
  owner: MemberId
  readers: MemberId[]
  now:
    | { kind: 'reading'; holder: MemberId }
    | { kind: 'passing'; holder: MemberId; to: MemberId }
    | { kind: 'holding'; holder: MemberId }
    | null
  waiting: MemberId[]
}

export function journey(b: LibraryBook): Journey {
  const { status, owner, holder, passTo } = b.state.book
  const circ = b.reads.filter((r) => r.via === 'CIRCULATION')
  // 주인이 맨 처음 읽은 경우(처음부터 읽은 책으로 등록)는 맨 앞 주인과 겹치므로 한 번만 보인다.
  const readers = circ.filter((r, i) => !(i === 0 && r.member === owner)).map((r) => r.member)

  let now: Journey['now'] = null
  if (status === 'READING' && !Object.hasOwn(b.state.readers, holder)) now = { kind: 'reading', holder }
  else if ((status === 'READY_TO_PASS' || status === 'RETURNING' || status === 'IN_TRANSIT') && passTo !== null)
    now = { kind: 'passing', holder, to: passTo }
  else if (status === 'HOLDING') now = { kind: 'holding', holder }

  return { owner, readers, now, waiting: b.state.queue.filter((m) => m !== passTo) }
}
