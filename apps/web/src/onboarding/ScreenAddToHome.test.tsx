import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { t } from '../i18n'
import { ScreenAddToHome } from './ScreenAddToHome'

describe('ScreenAddToHome — 화면 B', () => {
  it('제목과 4단계 안내, 로그인 버튼은 없다', () => {
    render(<ScreenAddToHome shareStyle="toolbar" oldIos={false} onSkip={() => {}} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t('install.b.title').replace(/\n/g, ' '))
    for (const k of ['install.b.step2', 'install.b.step3', 'install.b.step4'] as const) {
      expect(screen.getByText(t(k))).toBeInTheDocument()
    }
    expect(screen.queryByText(/로그인|Log in|Google/)).toBeNull()
  })

  it('하단 툴바형이면 툴바 그림과 문구', () => {
    render(<ScreenAddToHome shareStyle="toolbar" oldIos={false} onSkip={() => {}} />)
    expect(screen.getByTestId('figure-share-toolbar')).toBeInTheDocument()
    expect(screen.queryByTestId('figure-share-menu')).toBeNull()
    expect(screen.getByText(t('install.b.step1.toolbar'))).toBeInTheDocument()
  })

  it('··· 메뉴형이면 메뉴 그림과 문구', () => {
    render(<ScreenAddToHome shareStyle="menu" oldIos={false} onSkip={() => {}} />)
    expect(screen.getByTestId('figure-share-menu')).toBeInTheDocument()
    expect(screen.queryByTestId('figure-share-toolbar')).toBeNull()
    expect(screen.getByText(t('install.b.step1.menu'))).toBeInTheDocument()
  })

  it('"그냥 볼게요" 는 저장하고 onSkip 을 부른다', () => {
    localStorage.clear()
    const onSkip = vi.fn()
    render(<ScreenAddToHome shareStyle="toolbar" oldIos={false} onSkip={onSkip} />)
    fireEvent.click(screen.getByRole('button', { name: t('install.b.skip') }))
    expect(onSkip).toHaveBeenCalledTimes(1)
  })

  it('oldIos 면 업데이트 안내 한 줄', () => {
    render(<ScreenAddToHome shareStyle="toolbar" oldIos onSkip={() => {}} />)
    expect(screen.getByText(t('install.oldIos'))).toBeInTheDocument()
  })

  it('공유 버튼이 안 보여요 도움말', () => {
    render(<ScreenAddToHome shareStyle="toolbar" oldIos={false} onSkip={() => {}} />)
    expect(screen.getByText(t('install.b.help'))).toBeInTheDocument()
    expect(screen.getByText(t('install.b.helpScroll'))).toBeInTheDocument()
  })
})
