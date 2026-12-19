export type EnvInput = {
  userAgent: string;
  standalone: boolean;
  maxTouchPoints: number;
  hasPushManager: boolean;
  hasNotification: boolean;
};

export type Env = {
  platform: 'ios' | 'android' | 'desktop';
  iosVersion: { major: number; minor: number } | null;
  inApp: 'instagram' | 'kakaotalk' | 'facebook' | 'line' | null;
  browser: 'safari' | 'chrome' | 'firefox' | 'edge' | 'other';
  standalone: boolean;
  pushCapable: boolean;
};

export type Screen = 'A' | 'A_PRIME' | 'B' | 'C' | 'OTHER';

function detectPlatform(ua: string, maxTouchPoints: number): Env['platform'] {
  if (/iPhone|iPad|iPod/.test(ua)) return 'ios';
  // iPadOS는 Macintosh UA로 오지만 터치 지점이 있다.
  if (/Macintosh/.test(ua) && maxTouchPoints > 1) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'desktop';
}

function detectIosVersion(ua: string): Env['iosVersion'] {
  // iOS 26 Safari는 UA의 OS가 18_7로 고정되므로 Version/ 을 먼저 본다.
  const m = /Version\/(\d+)\.(\d+)/.exec(ua) ?? /OS (\d+)_(\d+)/.exec(ua);
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]) };
}

function detectInApp(ua: string): Env['inApp'] {
  if (/Instagram/.test(ua)) return 'instagram';
  if (/KAKAOTALK/i.test(ua)) return 'kakaotalk';
  if (/FBAN|FBAV/.test(ua)) return 'facebook';
  if (/Line\//.test(ua)) return 'line';
  return null;
}

function detectBrowser(ua: string): Env['browser'] {
  if (/EdgiOS|EdgA|Edg\//.test(ua)) return 'edge';
  if (/FxiOS|Firefox\//.test(ua)) return 'firefox';
  if (/CriOS|Chrome\//.test(ua)) return 'chrome';
  if (/Safari\//.test(ua) && /Version\//.test(ua)) return 'safari';
  return 'other';
}

/** iOS 16.4 미만. 버전을 못 읽으면 낡은 것으로 보지 않는다. */
export function isOldIos(env: Pick<Env, 'platform' | 'iosVersion'>): boolean {
  if (env.platform !== 'ios' || env.iosVersion === null) return false;
  const { major, minor } = env.iosVersion;
  return major < 16 || (major === 16 && minor < 4);
}

/** 공유 메뉴 위치: iOS 26 이상은 `···` 메뉴형, 그 외·버전 모름은 하단 툴바형. 제안(미확정) — A4 실기기 기록 후 조정. */
export function shareMenuStyle(env: Env): 'toolbar' | 'menu' {
  return env.iosVersion !== null && env.iosVersion.major >= 26 ? 'menu' : 'toolbar';
}

export function detectEnv(input: EnvInput): Env {
  const ua = input.userAgent;
  const platform = detectPlatform(ua, input.maxTouchPoints);
  const iosVersion = platform === 'ios' ? detectIosVersion(ua) : null;
  const base = {
    platform,
    iosVersion,
    inApp: detectInApp(ua),
    browser: detectBrowser(ua),
    standalone: input.standalone,
  };
  const pushCapable =
    input.hasPushManager &&
    input.hasNotification &&
    (platform !== 'ios' || (input.standalone && !isOldIos(base)));
  return { ...base, pushCapable };
}

export function onboardingScreen(env: Env): { screen: Screen; oldIos: boolean } {
  const oldIos = isOldIos(env);
  if (env.standalone) return { screen: 'C', oldIos };
  if (env.inApp !== null) return { screen: 'A', oldIos };
  if (env.platform === 'ios') {
    return { screen: env.browser === 'safari' ? 'B' : 'A_PRIME', oldIos };
  }
  return { screen: 'OTHER', oldIos };
}

/** 브라우저에서 입력값을 모은다. 테스트 대상 아님. */
export function readEnvInput(): EnvInput {
  const nav = navigator as Navigator & { standalone?: boolean };
  return {
    userAgent: nav.userAgent,
    standalone:
      window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true,
    maxTouchPoints: nav.maxTouchPoints,
    hasPushManager: 'PushManager' in window,
    hasNotification: 'Notification' in window,
  };
}
