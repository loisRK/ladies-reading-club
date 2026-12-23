import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LibraryBook } from '../domain/library'
import { t } from '../i18n'

const h = vi.hoisted(() => ({ updateBookInfo: vi.fn(), setBookHolder: vi.fn(), archiveBook: vi.fn(), fetchLibrary: vi.fn(), fetchMe: vi.fn(), navigate: vi.fn() }))
vi.mock('../lib/members', async (orig) => ({ ...(await orig<typeof import('../lib/members')>()), fetchMe: h.fetchMe }))
vi.mock('../lib/books', () => ({ updateBookInfo: h.updateBookInfo, setBookHolder: h.setBookHolder, archiveBook: h.archiveBook }))
vi.mock('../lib/library', async (orig) => ({ ...(await orig<typeof import('../lib/library')>()), fetchLibrary: h.fetchLibrary }))
vi.mock('react-router', async (orig) => ({ ...(await orig<typeof import('react-router')>()), useNavigate: () => h.navigate }))
const { BookInfoForm } = await import('./BookInfoForm')
const { within } = await import('@testing-library/react')

type St = LibraryBook['state']
const mkBook = (state: Partial<St['book']> = {}, extra: Partial<St> = {}): LibraryBook =>
  ({
    id: 7, title: '궤도', author: '김초엽', publisher: '허블', coverUrl: 'https://x.test/c.jpg',
    createdAt: '', reads: [],
    state: {
      book: { status: 'AT_HOME', owner: 'bori', holder: 'bori', passTo: null, isbn: null, ...state },
      queue: [], readers: { bori: 'CIRCULATION' }, otherBooks: [], ...extra,
    },
  }) as unknown as LibraryBook
const lb = mkBook()

function setup(book: LibraryBook = lb) {
  const onDone = vi.fn()
  const onCancel = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BookInfoForm book={book} onDone={onDone} onCancel={onCancel} />
    </QueryClientProvider>,
  )
  return { onDone, onCancel }
}
const holderGroup = () => screen.findByRole('radiogroup', { name: t('holder.label') })
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

beforeEach(() => {
  h.updateBookInfo.mockReset().mockResolvedValue(undefined)
  h.setBookHolder.mockReset().mockResolvedValue(undefined)
  h.archiveBook.mockReset().mockResolvedValue(undefined)
  h.navigate.mockReset()
  h.fetchMe.mockReset().mockResolvedValue({ id: 'bori', displayName: '보리', role: 'member', status: 'active', onboardedAt: 'x', pushTestedAt: null })
  h.fetchLibrary.mockReset().mockResolvedValue({
    books: [], byId: new Map(), name: () => null,
    activeMembers: [{ id: 'bori', name: '보리' }, { id: 'momo', name: '모모' }, { id: 'dubu', name: '두부' }],
  })
})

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

  it('holder-change: 가진 사람을 모모(다 읽음)로 바꾸면 setBookHolder, 정보가 그대로면 updateBookInfo 안 부름', async () => {
    const { onDone } = setup()
    const g = await holderGroup()
    expect(within(g).getByRole('radio', { name: t('register.ownerMe') })).toBeChecked()
    fireEvent.click(within(g).getByRole('radio', { name: '모모' }))
    fireEvent.click(screen.getByRole('radio', { name: t('holder.done') }))
    fireEvent.click(screen.getByRole('button', { name: t('bookInfo.save') }))
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(h.setBookHolder).toHaveBeenCalledWith(7, 'momo', true)
    expect(h.updateBookInfo).not.toHaveBeenCalled()
  })

  it('holder-reading: 읽는 중으로 고르면 done=false', async () => {
    setup()
    fireEvent.click(within(await holderGroup()).getByRole('radio', { name: '모모' }))
    fireEvent.click(screen.getByRole('radio', { name: t('holder.reading') }))
    fireEvent.click(screen.getByRole('button', { name: t('bookInfo.save') }))
    await waitFor(() => expect(h.setBookHolder).toHaveBeenCalledWith(7, 'momo', false))
  })

  it('holder-no-passTo: 받을 차례인 사람은 고를 수 없다', async () => {
    setup(mkBook({ status: 'READY_TO_PASS', passTo: 'dubu' }, { queue: ['dubu'] }))
    const g = await holderGroup()
    expect(within(g).queryByRole('radio', { name: '두부' })).toBeNull()
  })

  it('holder-hidden-in-transit: 배송 중이면 가진 사람·삭제 칸이 없다', async () => {
    setup(mkBook({ status: 'IN_TRANSIT', holder: 'momo', passTo: 'dubu' }, { queue: ['dubu'] }))
    await screen.findByLabelText(t('bookInfo.title'))
    await waitFor(() => expect(h.fetchLibrary).toHaveBeenCalled())
    expect(screen.queryByRole('radiogroup', { name: t('holder.label') })).toBeNull()
    expect(screen.queryByRole('button', { name: t('book.delete') })).toBeNull()
  })

  it('delete: 확인 후 archiveBook, 책장으로', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: t('book.delete') }))
    expect(screen.getByText(t('book.deleteAsk'))).toBeInTheDocument()
    expect(h.archiveBook).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: t('book.deleteConfirm') }))
    await waitFor(() => expect(h.archiveBook).toHaveBeenCalledWith(7))
    expect(h.navigate).toHaveBeenCalledWith('/shelf')
  })
})
