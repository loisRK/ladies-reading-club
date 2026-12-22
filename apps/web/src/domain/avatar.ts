// 얼굴 동그라미(이름 첫 글자 + 색). 순수 함수.
export const AVATAR_COLORS = 5

/** 활성 멤버 목록(이름순) 안의 순서로 색을 고른다. 5명 모임이라 서로 다른 색. 목록에 없으면 id 해시. */
export function avatarColorIndex(members: readonly { id: string }[], id: string): number {
  const i = members.findIndex((m) => m.id === id)
  if (i >= 0) return i % AVATAR_COLORS
  let h = 0
  for (const c of id) h = (h * 31 + (c.codePointAt(0) ?? 0)) >>> 0
  return h % AVATAR_COLORS
}

export function initialOf(name: string): string {
  return [...name.trim()][0] ?? '?'
}
