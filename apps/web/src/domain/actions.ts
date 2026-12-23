// 버튼 매트릭스 (docs/db-schema.md 5장 + 설계 문서 5·5.1절). 순수 함수.
// 규칙은 transition.ts의 nextState와 같아야 한다. 같은 ISBN 검사는 그쪽 함수를 재사용하고,
// 나머지는 상태만 보고 정한다 (actions.test.ts가 시나리오 표 전체로 nextState와의 일치를 확인).
import { busyWithSameIsbn } from './transition'
import type { BookState, Ctx, MemberId } from './types'

export type UiAction = 'finish' | 'receive' | 'send' | 'reclaim' | 'cancel' | 'request' | 'separate' | 'edit' | 'findInfo' | 'archive'
export type ActionsView = {
  primary: UiAction[]
  more: UiAction[]
  note: 'readDone' | 'toSend' | 'sent' | 'holding' | 'toReturn' | null
}

/** ctx를 주면 active가 아닌 멤버에게는 아무 버튼도 주지 않는다. */
export function availableActions(state: BookState, me: MemberId, ctx?: Pick<Ctx, 'isActive'>): ActionsView {
  if (ctx && !ctx.isActive(me)) return { primary: [], more: [], note: null }
  const { status, owner, holder, passTo } = state.book
  if (status === 'ARCHIVED') return { primary: [], more: [], note: null }

  const isHolder = me === holder
  const isOwner = me === owner
  const hasRead = Object.hasOwn(state.readers, me)
  const isReceiver = me === passTo && (status === 'READY_TO_PASS' || status === 'RETURNING' || status === 'IN_TRANSIT')
  // 신청해서 받을 차례인 사람만 (전달 중인 반납의 주인은 신청 목록에 없어 취소할 것이 없다)
  const passingTo = me === passTo && (status === 'READY_TO_PASS' || status === 'IN_TRANSIT') && state.queue.includes(me)
  const queued = state.queue.includes(me)

  const primary: UiAction[] = []
  const more: UiAction[] = []

  if (isHolder && status === 'READING' && !hasRead) primary.push('finish')
  if (isReceiver) primary.push('receive')
  if (isHolder && (status === 'READY_TO_PASS' || status === 'RETURNING')) primary.push('send')
  if (isOwner && status === 'HOLDING') primary.push('reclaim')

  // 신청 취소: pass_to는 받기가 주 버튼이라 더보기로, 대기열 사람은 주 버튼
  if (passingTo) more.push('cancel')
  else if (queued) primary.push('cancel')

  // 읽고 싶어요 / 따로 읽었어요: 안 읽은 멤버만
  if (!hasRead) {
    const requestable =
      (!isHolder || status === 'AT_HOME') && !queued && me !== passTo && !busyWithSameIsbn(state, me)
    if (requestable) primary.push('request')
    if (!isHolder) more.push('separate')
  }

  if (isOwner) {
    more.push('edit')
    // 직접 입력해서 ISBN 없는 책: 검색해서 표지·ISBN·출판사 채우기 (fill_book_info)
    if (state.book.isbn === null) more.push('findInfo')
    if (status === 'AT_HOME' || (status === 'READING' && isHolder)) more.push('archive')
  }

  let note: ActionsView['note'] = null
  if (isHolder && status === 'READY_TO_PASS') note = 'toSend'
  else if (isHolder && status === 'IN_TRANSIT') note = 'sent'
  else if (isHolder && status === 'HOLDING') note = 'holding'
  else if (isHolder && status === 'RETURNING') note = 'toReturn'
  else if (hasRead) note = 'readDone'

  return { primary, more, note }
}
