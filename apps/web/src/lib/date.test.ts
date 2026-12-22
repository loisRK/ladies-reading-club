import { describe, expect, it } from 'vitest'
import { formatSeoulMonthDay, seoulToday } from './date'

describe('date', () => {
  it('seoulToday: UTC 15:30 은 서울 다음 날', () => {
    expect(seoulToday(new Date('2026-12-20T15:30:00Z'))).toBe('2026-12-21')
  })
  it('formatSeoulMonthDay: M/D', () => {
    expect(formatSeoulMonthDay('2026-12-02T16:00:00Z')).toBe('12/3')
  })
})
