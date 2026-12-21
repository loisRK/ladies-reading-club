import type { ReactElement } from 'react'
import type { Entry } from './entry'
import { ScreenWaiting } from './ScreenWaiting'

export type WaitingScreenProps = { entry: Extract<Entry, { kind: 'waiting' }> }

/** 입구가 승인 대기를 고르면 대기 화면을 보여 준다. */
export const WaitingScreen: (props: WaitingScreenProps) => ReactElement = () => <ScreenWaiting />
