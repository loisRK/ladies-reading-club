import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { t } from '../i18n'
import { InstallBanner } from './InstallBanner'

describe('InstallBanner', () => {
  it('홈 화면에 추가하라는 한 줄 안내', () => {
    render(<InstallBanner />)
    expect(screen.getByText(t('install.banner'))).toBeInTheDocument()
  })
})
