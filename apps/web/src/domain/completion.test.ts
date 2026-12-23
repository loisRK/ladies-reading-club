import { describe, expect, it } from 'vitest'
import { everyoneRead } from './completion'

const active = ['bori', 'momo', 'tofu']

describe('everyoneRead', () => {
  it('전원 CIRCULATION → true', () => {
    expect(everyoneRead({ bori: 'CIRCULATION', momo: 'CIRCULATION', tofu: 'CIRCULATION' }, active)).toBe(true)
  })
  it('한 명 빠지면 false', () => {
    expect(everyoneRead({ bori: 'CIRCULATION', momo: 'CIRCULATION' }, active)).toBe(false)
  })
  it('한 명이 SEPARATE여도 전원이면 true', () => {
    expect(everyoneRead({ bori: 'CIRCULATION', momo: 'SEPARATE', tofu: 'CIRCULATION' }, active)).toBe(true)
  })
  it('멤버 1명이면 false', () => {
    expect(everyoneRead({ bori: 'CIRCULATION' }, ['bori'])).toBe(false)
  })
  it('활성 멤버가 없으면 false', () => {
    expect(everyoneRead({}, [])).toBe(false)
  })
  it('비활성 멤버 기록이 더 있어도 활성 전원 기준', () => {
    expect(everyoneRead({ bori: 'CIRCULATION', momo: 'CIRCULATION', tofu: 'SEPARATE', kong: 'CIRCULATION' }, active)).toBe(true)
    expect(everyoneRead({ bori: 'CIRCULATION', momo: 'CIRCULATION', kong: 'CIRCULATION' }, active)).toBe(false)
  })
})
