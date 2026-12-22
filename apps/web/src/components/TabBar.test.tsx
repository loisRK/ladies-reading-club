import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { t } from '../i18n'
import { TabBar } from './TabBar'

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <TabBar />
    </MemoryRouter>,
  )

describe('TabBar', () => {
  it('홈·책장·현황·나 네 탭 (시안 순서)', () => {
    at('/')
    const links = screen.getAllByRole('link')
    expect(links.map((l) => l.textContent)).toEqual([t('nav.home'), t('nav.shelf'), t('nav.status'), t('nav.me')])
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/', '/shelf', '/status', '/me'])
  })

  it('현재 경로 탭만 aria-current=page', () => {
    at('/shelf')
    expect(screen.getByRole('link', { name: t('nav.shelf') })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: t('nav.home') })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: t('nav.me') })).not.toHaveAttribute('aria-current')
  })

  it('홈은 / 에서만 강조된다', () => {
    at('/me')
    expect(screen.getByRole('link', { name: t('nav.home') })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: t('nav.me') })).toHaveAttribute('aria-current', 'page')
  })
})
