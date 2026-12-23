import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ViewToggle } from './ViewToggle'

describe('ViewToggle', () => {
  beforeEach(() => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('ko-KR')
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('보기 방식 세 개를 라디오로 보여 준다', () => {
    render(<ViewToggle value="cover" onChange={() => {}} />)
    const group = screen.getByRole('radiogroup', { name: '책장 보기 방식' })
    expect(group).toBeInTheDocument()
    expect(screen.getAllByRole('radio')).toHaveLength(3)
    expect(screen.getByRole('radio', { name: '쌓아서 보기' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('radio', { name: '표지로 보기' })).toHaveAttribute('aria-checked', 'true')
  })

  it('value가 spine이면 책등 쪽이 선택됨', () => {
    render(<ViewToggle value="spine" onChange={() => {}} />)
    expect(screen.getByRole('radio', { name: '책등으로 보기' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: '표지로 보기' })).toHaveAttribute('aria-checked', 'false')
  })

  it('다른 쪽을 누르면 onChange', () => {
    const onChange = vi.fn()
    render(<ViewToggle value="spine" onChange={onChange} />)
    fireEvent.click(screen.getByRole('radio', { name: '표지로 보기' }))
    expect(onChange).toHaveBeenCalledWith('cover')
  })

  it('터치 영역 44px 이상', () => {
    render(<ViewToggle value="cover" onChange={() => {}} />)
    for (const r of screen.getAllByRole('radio')) {
      expect(r.className).toContain('min-h-11')
      expect(r.className).toContain('min-w-11')
    }
  })
})
