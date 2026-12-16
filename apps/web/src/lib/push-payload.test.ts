import { describe, expect, it } from 'vitest'
import { parsePushPayload } from './push-payload'

const FALLBACK_URL = '/check?from=push'

describe('parsePushPayload', () => {
  it('정상 값은 그대로 돌려준다', () => {
    expect(parsePushPayload({ title: 'a', body: 'b', url: '/x', badge: 3 })).toEqual({
      title: 'a',
      body: 'b',
      url: '/x',
      badge: 3,
    })
  })
  it('JSON이 아닌 값은 폴백', () => {
    expect(parsePushPayload('not json', 'ko')).toEqual({ title: '교환독서', body: '', url: FALLBACK_URL })
    expect(parsePushPayload(null, 'en').title).toBe('Book Relay')
    expect(parsePushPayload(undefined, 'ko').url).toBe(FALLBACK_URL)
  })
  it('빠진 필드는 기본값', () => {
    expect(parsePushPayload({ title: 'a' })).toEqual({ title: 'a', body: '', url: FALLBACK_URL })
  })
  it.each(['http://evil.com', 'https://evil.com/x', '//evil.com', 'javascript:alert(1)', 'x/y', '/\\evil.com'])(
    '외부·위험한 주소 %s 는 폴백',
    (url) => {
      expect(parsePushPayload({ title: 'a', body: 'b', url }).url).toBe(FALLBACK_URL)
    },
  )
  it('badge는 0 이상의 정수만', () => {
    expect(parsePushPayload({ title: 'a', badge: 0 }).badge).toBe(0)
    expect(parsePushPayload({ title: 'a', badge: -1 })).not.toHaveProperty('badge')
    expect(parsePushPayload({ title: 'a', badge: '3' })).not.toHaveProperty('badge')
  })
})
