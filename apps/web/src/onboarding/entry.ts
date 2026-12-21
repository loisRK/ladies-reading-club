import { isOldIos, onboardingScreen, type Env } from './env';

export type EntryInput = {
  env: Env;
  skippedInstall: boolean; // "추가하지 않고 그냥 볼게요" (localStorage)
  loggedIn: boolean;
  member: { status: 'pending' | 'active' | 'removed'; onboardedAt: string | null } | null;
};

export type Entry =
  | { kind: 'install'; screen: 'A' | 'A_PRIME' | 'B'; oldIos: boolean }
  | { kind: 'login'; oldIos: boolean; installBanner: boolean }
  | { kind: 'onboarding'; installBanner: boolean }
  | { kind: 'waiting'; installBanner: boolean }
  | { kind: 'blocked' } // removed
  | { kind: 'app'; installBanner: boolean };

/** 앱을 열 때 갈 화면을 정한다. 위에서부터 먼저 맞는 갈래. */
export function decideEntry(i: EntryInput): Entry {
  const { env } = i;
  const oldIos = isOldIos(env);
  const { screen } = onboardingScreen(env);

  // 인앱 브라우저는 건너뛰기와 무관하게 항상 안내 화면.
  if (screen === 'A') return { kind: 'install', screen: 'A', oldIos };
  if (env.platform === 'ios' && !env.standalone && !i.skippedInstall) {
    return { kind: 'install', screen: screen === 'B' ? 'B' : 'A_PRIME', oldIos };
  }

  const installBanner = env.platform === 'ios' && !env.standalone;
  if (!i.loggedIn) return { kind: 'login', oldIos, installBanner };
  if (i.member === null) return { kind: 'onboarding', installBanner };
  if (i.member.status === 'removed') return { kind: 'blocked' };
  if (i.member.status === 'active') return { kind: 'app', installBanner };
  if (i.member.onboardedAt === null) return { kind: 'onboarding', installBanner };
  return { kind: 'waiting', installBanner };
}
