import type { Entry } from './entry'
import { shareMenuStyle, type Env } from './env'
import { ScreenAddToHome } from './ScreenAddToHome'
import { ScreenOpenInSafari } from './ScreenOpenInSafari'

export type InstallScreenProps = {
  entry: Extract<Entry, { kind: 'install' }>
  env: Env
  /** "추가하지 않고 그냥 볼게요" — EntryGate 가 localStorage 에 저장하고 화면을 다시 정한다. */
  onSkip: () => void
}

/** 설치 안내: A·A′ 는 Safari 로 열기, B 는 홈 화면에 추가. */
export function InstallScreen({ entry, env, onSkip }: InstallScreenProps) {
  if (entry.screen === 'B') {
    return <ScreenAddToHome shareStyle={shareMenuStyle(env)} oldIos={entry.oldIos} onSkip={onSkip} />
  }
  return <ScreenOpenInSafari variant={entry.screen} inApp={env.inApp} oldIos={entry.oldIos} />
}
