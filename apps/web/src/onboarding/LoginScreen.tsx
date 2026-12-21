import type { ReactElement } from 'react'
import type { Entry } from './entry'
import { ScreenWelcomeLogin } from './ScreenWelcomeLogin'

export type LoginScreenProps = { entry: Extract<Entry, { kind: 'login' }> }

/** 입구가 로그인 화면을 고르면 환영·로그인 화면을 보여 준다. */
export const LoginScreen: (props: LoginScreenProps) => ReactElement = () => <ScreenWelcomeLogin />
