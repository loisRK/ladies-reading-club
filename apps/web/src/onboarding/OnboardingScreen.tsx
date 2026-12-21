import type { ReactElement } from 'react'
import type { Entry } from './entry'
import { OnboardingSteps } from './OnboardingSteps'

export type OnboardingScreenProps = { entry: Extract<Entry, { kind: 'onboarding' }> }

/** 입구가 온보딩을 고르면 이름 → 알림 → 배송 단계를 보여 준다. */
export const OnboardingScreen: (props: OnboardingScreenProps) => ReactElement = () => <OnboardingSteps />
