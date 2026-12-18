import type { BookState, MemberId } from './types'

/** 다음 받을 사람: 대기열(requests 순서)에서 pass_to와 보유자를 뺀 첫 사람. 없으면 null. */
export function nextReceiver(state: BookState): MemberId | null {
  const { holder, passTo } = state.book
  return state.queue.find((m) => m !== passTo && m !== holder) ?? null
}
