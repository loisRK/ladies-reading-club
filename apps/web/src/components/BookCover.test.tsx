import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { BookCover } from './BookCover'

describe('BookCover', () => {
  it('표지 주소가 있으면 이미지를 보여 준다', () => {
    const { container } = render(<BookCover title="궤도" coverUrl="https://x/y.jpg" size="card" />)
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://x/y.jpg')
  })

  it('주소가 없으면 제목 글자 표지', () => {
    const { container } = render(<BookCover title="궤도" coverUrl={null} size="card" />)
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('궤도')).toBeInTheDocument()
  })

  it('이미지가 안 열리면 제목 글자 표지로 바뀐다', () => {
    const { container } = render(<BookCover title="고래" coverUrl="https://x/bad.jpg" size="large" />)
    fireEvent.error(container.querySelector('img') as HTMLImageElement)
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('고래')).toBeInTheDocument()
  })
})
