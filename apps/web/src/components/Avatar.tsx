import { AVATAR_COLORS, avatarColorIndex, initialOf } from '../domain/avatar'

// Tailwind가 찾을 수 있게 클래스 이름을 통째로 적는다
const BG = ['bg-av-0', 'bg-av-1', 'bg-av-2', 'bg-av-3', 'bg-av-4'] as const
const SIZE = { sm: 'size-[26px] text-xs', md: 'size-9 text-[15px]', lg: 'size-[72px] text-[28px]' } as const

/** 이름 첫 글자 동그라미. 이름은 옆 글자로 이미 읽히므로 장식(aria-hidden). */
export function Avatar({ id, name, members, size = 'md' }: { id: string; name: string; members: readonly { id: string }[]; size?: keyof typeof SIZE }) {
  const bg = BG[avatarColorIndex(members, id) % AVATAR_COLORS]
  return (
    <span aria-hidden="true" data-testid="avatar" className={`inline-grid shrink-0 place-items-center rounded-full font-extrabold text-ink ${bg} ${SIZE[size]}`}>
      {initialOf(name)}
    </span>
  )
}
