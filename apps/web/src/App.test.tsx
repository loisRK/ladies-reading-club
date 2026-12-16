import { render, screen } from '@testing-library/react'
import { App } from './App'
import { APP_NAME } from './appName'

describe('App 라우팅', () => {
  it('/ 에서는 앱 이름 제목을 보여준다', () => {
    window.history.pushState({}, '', '/')
    render(<App />)
    expect(screen.getByRole('heading', { name: APP_NAME })).toBeInTheDocument()
    expect(APP_NAME).toBe('교환독서')
  })

  it('/check 에서는 check-page 를 보여준다', () => {
    window.history.pushState({}, '', '/check')
    render(<App />)
    expect(screen.getByTestId('check-page')).toBeInTheDocument()
  })
})
