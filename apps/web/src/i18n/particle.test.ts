import { describe, expect, it } from 'vitest'
import { withSubject } from './particle'

describe('withSubject', () => {
  it('받침이 있으면 이', () => {
    expect(withSubject('밤톨')).toBe('밤톨이')
    expect(withSubject('콩이')).toBe('콩이가')
  })
  it('받침이 없으면 가', () => {
    expect(withSubject('보리')).toBe('보리가')
    expect(withSubject('모모')).toBe('모모가')
    expect(withSubject('두부')).toBe('두부가')
  })
  it('한글이 아닌 끝 글자면 이(가)', () => {
    expect(withSubject('Amy')).toBe('Amy이(가)')
    expect(withSubject('Min2')).toBe('Min2이(가)')
  })
  it('빈 이름은 그대로', () => {
    expect(withSubject('')).toBe('')
  })
})
