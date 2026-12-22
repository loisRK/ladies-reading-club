import { describe, expect, it } from 'vitest'
import { AVATAR_COLORS, avatarColorIndex, initialOf } from './avatar'

describe('avatar', () => {
  const members = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }]
  it('멤버 목록 순서대로 서로 다른 색 (5명까지)', () => {
    expect(members.map((m) => avatarColorIndex(members, m.id))).toEqual([0, 1, 2, 3, 4])
  })
  it('6번째부터는 다시 처음 색', () => {
    expect(avatarColorIndex([...members, { id: 'f' }], 'f')).toBe(0)
  })
  it('목록에 없는 사람도 0..4 중 늘 같은 색', () => {
    const i = avatarColorIndex(members, 'ghost')
    expect(i).toBe(avatarColorIndex(members, 'ghost'))
    expect(i).toBeGreaterThanOrEqual(0)
    expect(i).toBeLessThan(AVATAR_COLORS)
  })
  it('첫 글자 (앞뒤 공백 무시, 없으면 ?)', () => {
    expect(initialOf(' 보리 ')).toBe('보')
    expect(initialOf('')).toBe('?')
  })
})
