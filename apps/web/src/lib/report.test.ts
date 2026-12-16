import { describe, expect, it } from 'vitest'
import { detectEnv, onboardingScreen } from '../onboarding/env'
import { UA } from '../onboarding/ua-fixtures'
import { formatCheckReport, maskEmail, type CheckState } from './report'

function stateFor(ua: string, overrides: Partial<CheckState> = {}): CheckState {
  const env = detectEnv({
    userAgent: ua,
    standalone: false,
    maxTouchPoints: 5,
    hasPushManager: true,
    hasNotification: true,
  })
  return {
    env,
    screen: onboardingScreen(env),
    userAgent: ua,
    permission: 'default',
    loggedIn: true,
    ...overrides,
  }
}

describe('formatCheckReport', () => {
  it('감지 값과 UA 전체를 줄 단위로 넣는다', () => {
    const lines = formatCheckReport(stateFor(UA.iosInstagram)).split('\n')
    expect(lines).toContain('screen: A')
    expect(lines).toContain('iosVersion: iOS 17.2')
    expect(lines).toContain('standalone: no')
    expect(lines).toContain('permission: default')
    expect(lines).toContain('platform: ios')
    expect(lines).toContain('browser: other')
    expect(lines).toContain('inApp: instagram')
    expect(lines).toContain('oldIos: no')
    expect(lines).toContain('pushCapable: no')
    expect(lines).toContain('loggedIn: yes')
    expect(lines).toContain(`ua: ${UA.iosInstagram}`)
  })

  it('iOS 가 아니면 iosVersion 은 -', () => {
    const report = formatCheckReport(stateFor(UA.androidChrome, { loggedIn: false }))
    expect(report).toContain('iosVersion: -')
    expect(report).toContain('inApp: -')
    expect(report).toContain('loggedIn: no')
  })

  it('마지막 알림·검색 결과를 넣는다', () => {
    const report = formatCheckReport(
      stateFor(UA.iosSafari17, {
        lastPush: { sent: 2, removed: 1, failed: 0 },
        lastSearch: { query: '채식주의자', count: 0, error: 'unavailable' },
      }),
    )
    expect(report).toContain('lastPush: sent 2 / removed 1 / failed 0')
    expect(report).toContain('lastSearch: "채식주의자" count 0 error unavailable')
  })

  it('알림·검색 기록이 없으면 - 로 둔다', () => {
    const report = formatCheckReport(stateFor(UA.iosSafari17))
    expect(report).toContain('lastPush: -')
    expect(report).toContain('lastSearch: -')
  })

  it('이메일·사용자 id 같은 개인정보는 넣지 않는다', () => {
    const state = stateFor(UA.iosSafari17) as CheckState & Record<string, unknown>
    // 실수로 넘겨도 출력에 나오지 않아야 한다
    state.email = 'bori@example.com'
    state.userId = '00000000-0000-0000-0000-000000000001'
    const report = formatCheckReport(state)
    expect(report).not.toContain('@')
    expect(report).not.toContain('00000000-0000')
  })
})

describe('maskEmail', () => {
  it('앞 글자와 도메인만 남긴다', () => {
    expect(maskEmail('bori@example.com')).toBe('b***@example.com')
  })
  it('@ 가 없으면 *** ', () => {
    expect(maskEmail('bori')).toBe('***')
  })
})
