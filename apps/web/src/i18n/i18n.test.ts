import { describe, expect, it, afterEach, vi } from 'vitest'
import { currentLocale, pickLocale, t } from './index'
import { en } from './en'
import { ko } from './ko'

describe('pickLocale', () => {
  it('폰 언어 접두사로 ko/en 을 고른다', () => {
    expect(pickLocale('ko-KR')).toBe('ko')
    expect(pickLocale('en-US')).toBe('en')
    expect(pickLocale('en')).toBe('en')
  })

  it('지원하지 않는 언어와 값 없음은 한국어가 기본', () => {
    expect(pickLocale('ja-JP')).toBe('ko')
    expect(pickLocale(undefined)).toBe('ko')
  })
})

describe('t', () => {
  it('지정한 locale 의 문구를 돌려준다', () => {
    expect(t('app.name', undefined, 'en')).toBe('Book Relay')
    expect(t('app.name', undefined, 'ko')).toBe('교환독서')
  })

  it('{name} 치환 변수를 채운다', () => {
    expect(t('check.push.sentCount', { n: 2 }, 'ko')).toBe('2개 기기로 보냈어요')
    expect(t('check.push.sentCount', { n: 2 }, 'en')).toBe('Sent to 2 device(s)')
  })

  it('값이 없는 {var} 는 그대로 둔다', () => {
    expect(t('check.push.sentCount', undefined, 'ko')).toBe('{n}개 기기로 보냈어요')
  })
})

describe('사전 일치', () => {
  it('en 과 ko 는 같은 키를 가진다', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(ko).sort())
  })
})

describe('currentLocale', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('navigator.language 를 따른다', () => {
    vi.stubGlobal('navigator', { language: 'en-GB' })
    expect(currentLocale()).toBe('en')
  })
})
