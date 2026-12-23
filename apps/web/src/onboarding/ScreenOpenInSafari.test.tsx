import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { t } from '../i18n'

const flags = vi.hoisted(() => ({ SAFARI_SCHEME_BUTTON: false }))
vi.mock('./flags', () => flags)

const { ScreenOpenInSafari } = await import('./ScreenOpenInSafari')

afterEach(() => {
  flags.SAFARI_SCHEME_BUTTON = false
  vi.unstubAllGlobals()
})

describe('ScreenOpenInSafari — 화면 A', () => {
  it('인스타그램이면 인스타그램 문구와 메뉴 안내', () => {
    render(<ScreenOpenInSafari variant="A" inApp="instagram" oldIos={false} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t('install.a.title').replace(/\n/g, ' '))
    expect(screen.getByText(t('install.a.desc.instagram'))).toBeInTheDocument()
    expect(screen.getByText(t('install.a.menu1.instagram'))).toBeInTheDocument()
  })

  it('카카오톡이면 카카오톡 문구', () => {
    render(<ScreenOpenInSafari variant="A" inApp="kakaotalk" oldIos={false} />)
    expect(screen.getByText(t('install.a.desc.kakaotalk'))).toBeInTheDocument()
    expect(screen.getByText(t('install.a.menu1.kakaotalk'))).toBeInTheDocument()
  })

  it('SAFARI_SCHEME_BUTTON=false 면 [Safari로 열기] 가 없다', () => {
    render(<ScreenOpenInSafari variant="A" inApp="instagram" oldIos={false} />)
    expect(screen.queryByText(t('install.a.openSafari'))).toBeNull()
  })

  it('SAFARI_SCHEME_BUTTON=true 면 [Safari로 열기] 가 있다', () => {
    flags.SAFARI_SCHEME_BUTTON = true
    render(<ScreenOpenInSafari variant="A" inApp="instagram" oldIos={false} />)
    expect(screen.getByText(t('install.a.openSafari'))).toBeInTheDocument()
  })

  it('[주소 복사하기] 는 현재 주소를 복사하고 복사됐다고 알려 준다', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    render(<ScreenOpenInSafari variant="A" inApp="instagram" oldIos={false} />)
    fireEvent.click(screen.getByRole('button', { name: t('install.a.copy') }))
    await waitFor(() => expect(screen.getByText(t('install.a.copied'))).toBeInTheDocument())
    expect(writeText).toHaveBeenCalledWith(location.href)
  })

  it('복사에 실패하면 다른 방법을 알려 준다', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('x'))
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    render(<ScreenOpenInSafari variant="A" inApp="instagram" oldIos={false} />)
    fireEvent.click(screen.getByRole('button', { name: t('install.a.copy') }))
    await waitFor(() => expect(screen.getByText(t('install.a.copyFailed'))).toBeInTheDocument())
  })

  it('왜 Safari 인지 펼쳐 볼 수 있다', () => {
    render(<ScreenOpenInSafari variant="A" inApp="instagram" oldIos={false} />)
    expect(screen.getByText(t('install.a.why'))).toBeInTheDocument()
    expect(screen.getByText(t('install.a.whyBody'))).toBeInTheDocument()
  })

  it('oldIos 면 업데이트 안내 한 줄', () => {
    render(<ScreenOpenInSafari variant="A" inApp="instagram" oldIos />)
    expect(screen.getByText(t('install.oldIos'))).toBeInTheDocument()
  })

  it('oldIos 가 아니면 업데이트 안내가 없다', () => {
    render(<ScreenOpenInSafari variant="A" inApp="instagram" oldIos={false} />)
    expect(screen.queryByText(t('install.oldIos'))).toBeNull()
  })
})

describe('ScreenOpenInSafari — 화면 A′', () => {
  it('방법 3(주소 복사)만 보여 준다', () => {
    flags.SAFARI_SCHEME_BUTTON = true
    render(<ScreenOpenInSafari variant="A_PRIME" inApp={null} oldIos={false} />)
    expect(screen.getByText(t('install.a.titlePrime'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('install.a.copy') })).toBeInTheDocument()
    expect(screen.queryByText(t('install.a.openSafari'))).toBeNull()
    expect(screen.queryByText(t('install.a.method2'))).toBeNull()
  })
})
