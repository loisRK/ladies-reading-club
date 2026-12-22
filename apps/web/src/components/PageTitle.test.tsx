import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PageTitle } from './PageTitle'

describe('PageTitle', () => {
  it('탭 화면 제목은 같은 높이의 머리 줄 안에 h1로 그린다', () => {
    render(<PageTitle title="할 일" />)
    const h1 = screen.getByRole('heading', { level: 1, name: '할 일' })
    expect(h1.closest('header')).toHaveAttribute('data-page-title')
  })

  it('오른쪽 버튼이 있어도 같은 머리 줄 안에 둔다', () => {
    render(<PageTitle title="책장" action={<button type="button">책 등록</button>} />)
    const header = screen.getByRole('heading', { level: 1 }).closest('header')
    expect(header).toContainElement(screen.getByRole('button', { name: '책 등록' }))
  })
})
