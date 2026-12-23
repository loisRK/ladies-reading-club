import type { MessageKey } from '../i18n'
import type { Database } from '../lib/database.types'

type Enums = Database['public']['Enums']

export type MemberId = string
export type BookStatus = Enums['book_status']
export type ReadVia = Enums['read_via']
export type RegisterMode = Enums['register_mode']

export type BookCore = {
  status: BookStatus
  owner: MemberId
  holder: MemberId
  passTo: MemberId | null
  isbn: string | null
}

export type BookState = {
  book: BookCore
  /** requests 순서 그대로 (priority → requested_at). pass_to도 받을 때까지 들어 있다. */
  queue: MemberId[]
  readers: Record<MemberId, ReadVia>
  /** 같은 ISBN 검사용 다른 책들 */
  otherBooks: BookState[]
}

export type Ctx = {
  /** YYYY-MM-DD, Asia/Seoul 기준 오늘 */
  today: string
  isActive: (m: MemberId) => boolean
}

export type Action =
  /** holder: 지금 가진 멤버(없거나 주인이면 주인). holderDone: 그 사람이 다 읽었는지 */
  | { type: 'register'; owner: MemberId; mode: RegisterMode; isbn: string | null; title: string; holder?: MemberId; holderDone?: boolean }
  | { type: 'request' }
  | { type: 'cancel' }
  | { type: 'finish'; finishedOn?: string }
  | { type: 'reclaim' }
  /** 한 권만. 여러 권 보내기는 RPC가 권별로 같은 규칙을 반복한다. */
  | { type: 'send' }
  /** 한 권만. 여러 권 받기는 RPC가 권별로 같은 규칙을 반복한다. */
  | { type: 'receive' }
  | { type: 'separate'; finishedOn?: string }
  | { type: 'updateFinished'; finishedOn: string }
  | { type: 'archive' }
  /** 주인이 지금 가진 사람을 바로잡는다 (배송 중이 아닐 때) */
  | { type: 'setHolder'; holder: MemberId; holderDone: boolean }

export const FAIL_KEYS = [
  'error.notActiveMember',
  'error.notFound',
  'error.notHolder',
  'error.notReceiver',
  'error.notOwner',
  'error.notQueued',
  'error.alreadyRead',
  'error.alreadyQueued',
  'error.isHolder',
  'error.sameIsbnBusy',
  'error.archived',
  'error.badState',
  'error.futureDate',
  'error.ownerNotActive',
  'error.notReader',
  'error.badShipping',
  'error.badBookInfo',
  'error.notAdmin',
  'error.hasIsbn',
  'error.badHolder',
] as const satisfies readonly MessageKey[]

export type FailKey = (typeof FAIL_KEYS)[number]

export type EventType =
  | 'REGISTER'
  | 'REQUEST'
  | 'CANCEL'
  | 'FINISH'
  | 'HOLD'
  | 'RECLAIM'
  | 'SEND'
  | 'RECEIVE'
  | 'SEPARATE_READ'
  | 'EDIT'
  | 'ARCHIVE'
  | 'FORCE_TRANSFER'

export type Outcome =
  | { ok: true; state: BookState; events: EventType[] }
  | { ok: false; error: FailKey }
