import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LibraryBook } from '../domain/library'
import { t } from '../i18n'

const h = vi.hoisted(() => ({ updateBookInfo: vi.fn() }))
vi.mock('../lib/books', () => h)
const { BookInfoForm } = await import('./BookInfoForm')

const lb = {
  id: 7, title: '궤도', author: '김초엽', publisher: '허블', coverUrl: 'https://x.test/c.jpg',
  createdAt: '', reads: [], state: {},
} as unknown as LibraryBook

function setup() {
  const onDone = vi.fn()
  const onCancel = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BookInfoForm book={lb} onDone={onDone} onCancel={onCancel} />
    </QueryClientProvider>,
  )
  return { onDone, onCancel }
}
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

beforeEach(() => h.updateBookInfo.mockReset().mockResolvedValue(undefined))

describe('BookInfoForm', () => {
  it('기존 값을 채워 보여 준다', () => {
    setup()
    expect(screen.getByLabelText(t('bookInfo.title'))).toHaveValue('궤도')
    expect(screen.getByLabelText(t('bookInfo.author'))).toHaveValue('김초엽')
    expect(screen.getByLabelText(t('bookInfo.publisher'))).toHaveValue('허블')
    expect(screen.getByLabelText(t('bookInfo.coverUrl'))).toHaveValue('https://x.test/c.jpg')
  })

  it('cover-http: https 가 아닌 표지 주소는 그 칸에 안내하고 저장하지 않는다', () => {
    setup()
    type(t('bookInfo.coverUrl'), 'http://x.test/c.jpg')
    fireEvent.click(screen.getByRole('button', { name: t('bookInfo.save') }))
    expect(screen.getByText(t('bookInfo.error.coverUrl'))).toBeInTheDocument()
    expect(screen.getByLabelText(t('bookInfo.coverUrl'))).toHaveAttribute('aria-invalid', 'true')
    expect(h.updateBookInfo).not.toHaveBeenCalled()
  })

  it('취소는 onCancel 만 부르고 onDone 은 부르지 않는다', () => {
    const { onDone, onCancel } = setup()
    fireEvent.click(screen.getByRole('button', { name: t('common.cancel') }))
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onDone).not.toHaveBeenCalled()
  })

  it('표지 주소 오류 문구는 https 와 500자 규칙을 둘 다 말한다', () => {
    expect(t('bookInfo.error.coverUrl', undefined, 'ko')).toContain('500')
    expect(t('bookInfo.error.coverUrl', undefined, 'en')).toContain('500')
  })

  it('저장은 앞뒤 공백을 지운 값으로 부르고 onDone', async () => {
    const { onDone } = setup()
    type(t('bookInfo.title'), '  새 제목 ')
    type(t('bookInfo.author'), '  ')
    fireEvent.click(screen.getByRole('button', { name: t('bookInfo.save') }))
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(h.updateBookInfo).toHaveBeenCalledWith(7, {
      title: '새 제목', author: null, publisher: '허블', coverUrl: 'https://x.test/c.jpg',
    })
  })
})
