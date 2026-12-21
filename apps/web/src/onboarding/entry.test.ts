import { describe, expect, it } from 'vitest';
import { detectEnv, type EnvInput } from './env';
import { decideEntry, type Entry, type EntryInput } from './entry';
import { UA } from './ua-fixtures';

const env = (userAgent: string, o: Partial<EnvInput> = {}) =>
  detectEnv({
    userAgent,
    standalone: false,
    maxTouchPoints: 0,
    hasPushManager: true,
    hasNotification: true,
    ...o,
  });

const iosSafari = env(UA.iosSafari17);
const installed = env(UA.iosSafari17, { standalone: true });

type Member = EntryInput['member'];
const pendingNew: Member = { status: 'pending', onboardedAt: null };
const pendingDone: Member = { status: 'pending', onboardedAt: '2026-12-20T00:00:00Z' };
const active: Member = { status: 'active', onboardedAt: '2026-12-20T00:00:00Z' };

describe('decideEntry', () => {
  it.each<[string, EntryInput, Entry]>([
    ['instagram-inapp', { env: env(UA.iosInstagram), skippedInstall: false, loggedIn: false, member: null }, { kind: 'install', screen: 'A', oldIos: false }],
    ['instagram-even-if-skipped', { env: env(UA.iosInstagram), skippedInstall: true, loggedIn: true, member: active }, { kind: 'install', screen: 'A', oldIos: false }],
    ['android-inapp', { env: env(UA.androidInstagram), skippedInstall: false, loggedIn: false, member: null }, { kind: 'install', screen: 'A', oldIos: false }],
    ['chrome-ios', { env: env(UA.iosChrome), skippedInstall: false, loggedIn: false, member: null }, { kind: 'install', screen: 'A_PRIME', oldIos: false }],
    ['chrome-ios-skipped', { env: env(UA.iosChrome), skippedInstall: true, loggedIn: false, member: null }, { kind: 'login', oldIos: false, installBanner: true }],
    ['safari-not-installed', { env: iosSafari, skippedInstall: false, loggedIn: false, member: null }, { kind: 'install', screen: 'B', oldIos: false }],
    ['safari-skipped-login', { env: iosSafari, skippedInstall: true, loggedIn: false, member: null }, { kind: 'login', oldIos: false, installBanner: true }],
    ['android-login', { env: env(UA.androidChrome), skippedInstall: false, loggedIn: false, member: null }, { kind: 'login', oldIos: false, installBanner: false }],
    ['desktop-login', { env: env(UA.windowsChrome), skippedInstall: false, loggedIn: false, member: null }, { kind: 'login', oldIos: false, installBanner: false }],
    ['standalone-logged-out', { env: installed, skippedInstall: false, loggedIn: false, member: null }, { kind: 'login', oldIos: false, installBanner: false }],
    ['member-null', { env: installed, skippedInstall: false, loggedIn: true, member: null }, { kind: 'onboarding', installBanner: false }],
    ['removed', { env: installed, skippedInstall: false, loggedIn: true, member: { status: 'removed', onboardedAt: null } }, { kind: 'blocked' }],
    ['active-without-onboarded', { env: installed, skippedInstall: false, loggedIn: true, member: { status: 'active', onboardedAt: null } }, { kind: 'app', installBanner: false }],
    ['pending-not-onboarded', { env: installed, skippedInstall: false, loggedIn: true, member: pendingNew }, { kind: 'onboarding', installBanner: false }],
    ['pending-onboarded', { env: installed, skippedInstall: false, loggedIn: true, member: pendingDone }, { kind: 'waiting', installBanner: false }],
    ['active', { env: installed, skippedInstall: false, loggedIn: true, member: active }, { kind: 'app', installBanner: false }],
    ['active-skipped-banner', { env: iosSafari, skippedInstall: true, loggedIn: true, member: active }, { kind: 'app', installBanner: true }],
    ['old-ios-flag-install', { env: env(UA.iosSafari163), skippedInstall: false, loggedIn: false, member: null }, { kind: 'install', screen: 'B', oldIos: true }],
    ['old-ios-flag-login', { env: env(UA.iosSafari163), skippedInstall: true, loggedIn: false, member: null }, { kind: 'login', oldIos: true, installBanner: true }],
  ])('%s', (_name, input, expected) => {
    expect(decideEntry(input)).toEqual(expected);
  });
});
