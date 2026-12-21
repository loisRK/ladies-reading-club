import { describe, expect, it } from 'vitest';
import { detectEnv, onboardingScreen, shareMenuStyle, type EnvInput } from './env';
import { UA } from './ua-fixtures';

const input = (userAgent: string, o: Partial<EnvInput> = {}): EnvInput => ({
  userAgent,
  standalone: false,
  maxTouchPoints: 0,
  hasPushManager: true,
  hasNotification: true,
  ...o,
});

describe('detectEnv + onboardingScreen', () => {
  it.each([
    ['iOS 인스타 인앱', UA.iosInstagram, {}, { inApp: 'instagram', platform: 'ios' }, { screen: 'A', oldIos: false }],
    ['iOS 카톡 인앱', UA.iosKakaotalk, {}, { inApp: 'kakaotalk' }, { screen: 'A', oldIos: false }],
    ['iOS 페북 인앱', UA.iosFacebook, {}, { inApp: 'facebook' }, { screen: 'A', oldIos: false }],
    ['iOS 라인 인앱', UA.iosLine, {}, { inApp: 'line' }, { screen: 'A', oldIos: false }],
    ['안드로이드 인스타 인앱', UA.androidInstagram, {}, { inApp: 'instagram', platform: 'android' }, { screen: 'A', oldIos: false }],
    ['iOS 크롬', UA.iosChrome, {}, { browser: 'chrome' }, { screen: 'A_PRIME', oldIos: false }],
    ['iOS 파이어폭스', UA.iosFirefox, {}, { browser: 'firefox' }, { screen: 'A_PRIME', oldIos: false }],
    ['iOS 엣지', UA.iosEdge, {}, { browser: 'edge' }, { screen: 'A_PRIME', oldIos: false }],
    ['iOS 크롬 홈 화면 앱', UA.iosChrome, { standalone: true }, { browser: 'chrome' }, { screen: 'C', oldIos: false }],
    ['iOS 17 Safari', UA.iosSafari17, {}, { browser: 'safari', iosVersion: { major: 17, minor: 2 } }, { screen: 'B', oldIos: false }],
    ['iOS 17 Safari 홈 화면 앱', UA.iosSafari17, { standalone: true }, {}, { screen: 'C', oldIos: false }],
    ['iOS 16.3 Safari', UA.iosSafari163, {}, { iosVersion: { major: 16, minor: 3 } }, { screen: 'B', oldIos: true }],
    ['iOS 16.4 Safari', UA.iosSafari164, {}, { iosVersion: { major: 16, minor: 4 } }, { screen: 'B', oldIos: false }],
    ['iPadOS (Macintosh UA, 터치 5)', UA.ipadOsSafari, { maxTouchPoints: 5 }, { platform: 'ios', iosVersion: { major: 17, minor: 2 } }, { screen: 'B', oldIos: false }],
    ['같은 UA, 터치 0 = 맥', UA.ipadOsSafari, { maxTouchPoints: 0 }, { platform: 'desktop', iosVersion: null }, { screen: 'OTHER', oldIos: false }],
    ['안드로이드 크롬', UA.androidChrome, {}, { platform: 'android', browser: 'chrome', inApp: null }, { screen: 'OTHER', oldIos: false }],
    ['맥 Safari', UA.macSafari, {}, { platform: 'desktop', browser: 'safari' }, { screen: 'OTHER', oldIos: false }],
    ['윈도 크롬', UA.windowsChrome, {}, { platform: 'desktop', browser: 'chrome' }, { screen: 'OTHER', oldIos: false }],
  ] as const)('%s', (_name, ua, overrides, envPart, screen) => {
    const env = detectEnv(input(ua, overrides));
    expect(env).toMatchObject(envPart);
    expect(onboardingScreen(env)).toEqual(screen);
  });
});

describe('pushCapable', () => {
  it.each([
    ['iOS 홈 화면 앱 17', UA.iosSafari17, { standalone: true }, true],
    ['iOS 브라우저 탭', UA.iosSafari17, {}, false],
    ['iOS 16.3 홈 화면 앱', UA.iosSafari163, { standalone: true }, false],
    ['iOS 16.4 홈 화면 앱', UA.iosSafari164, { standalone: true }, true],
    ['안드로이드 크롬', UA.androidChrome, {}, true],
    ['안드로이드 PushManager 없음', UA.androidChrome, { hasPushManager: false }, false],
    ['안드로이드 Notification 없음', UA.androidChrome, { hasNotification: false }, false],
    ['iOS 홈 화면 앱인데 PushManager 없음', UA.iosSafari17, { standalone: true, hasPushManager: false }, false],
  ] as const)('%s', (_name, ua, overrides, expected) => {
    expect(detectEnv(input(ua, overrides)).pushCapable).toBe(expected);
  });
});

describe('iosVersion은 Version/ 을 먼저 본다', () => {
  it('OS 18_7 + Version/26.1 → 26.1', () => {
    expect(detectEnv(input(UA.iosSafari26)).iosVersion).toEqual({ major: 26, minor: 1 });
  });
  it('Version/ 이 없으면 OS 값 (크롬 iOS)', () => {
    expect(detectEnv(input(UA.iosChrome)).iosVersion).toEqual({ major: 17, minor: 2 });
  });
});

describe('shareMenuStyle', () => {
  it.each([
    ['iOS 26 Safari', UA.iosSafari26, 'menu'],
    ['iOS 17 Safari', UA.iosSafari17, 'toolbar'],
    ['안드로이드(버전 모름)', UA.androidChrome, 'toolbar'],
  ] as const)('%s', (_name, ua, expected) => {
    expect(shareMenuStyle(detectEnv(input(ua)))).toBe(expected);
  });
});
