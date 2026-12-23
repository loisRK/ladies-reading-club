import type { MemberId, ReadVia } from './types'

/** 활성 멤버 전원이 읽었는가. 멤버가 2명 미만이면 의미가 없으니 false. */
export function everyoneRead(readers: Record<MemberId, ReadVia>, activeMemberIds: MemberId[]): boolean {
  return activeMemberIds.length >= 2 && activeMemberIds.every((m) => Object.hasOwn(readers, m))
}
