import { describe, expect, it } from 'vitest'
import { formatSeoulFullDate, formatSeoulMonthDay, seoulToday } from './date'

describe('date', () => {
  it('seoulToday: UTC 15:30 은 서울 다음 날', () => {
    expect(seoulToday(new Date('2026-12-20T15:30:00Z'))).toBe('2026-12-21')
  })
  it('formatSeoulMonthDay: M/D', () => {
    expect(formatSeoulMonthDay('2026-12-02T16:00:00Z')).toBe('12/3')
  })
})

describe('formatSeoulFullDate', () => {
  it('서울 기준 연·월·일·요일 (한국어)', () => {
    expect(formatSeoulFullDate(new Date('2026-12-16T03:00:00Z'), 'ko')).toBe('2026년 12월 16일 수요일')
  })
  it('UTC로는 전날이어도 서울 날짜로', () => {
    expect(formatSeoulFullDate(new Date('2026-12-15T16:00:00Z'), 'ko')).toBe('2026년 12월 16일 수요일')
  })
  it('영어', () => {
    expect(formatSeoulFullDate(new Date('2026-12-16T03:00:00Z'), 'en')).toBe('Wednesday, December 16')
  })
})
