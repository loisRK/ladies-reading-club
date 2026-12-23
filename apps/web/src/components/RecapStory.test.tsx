import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { LibraryBook } from '../domain/library'
import type { YearRecap } from '../domain/recap'
import { t } from '../i18n'
import { RecapStory } from './RecapStory'

const book = (id: number): LibraryBook => ({
  id, title: `책${id}`, author: null, publisher: null, coverUrl: null, pageCount: null, kdcCode: null, createdAt: 'x',
  state: { book: { status: 'AT_HOME', owner: 'bori', holder: 'bori', passTo: null, isbn: null }, queue: [], readers: {}, otherBooks: [] },
  reads: [],
})
const recap: YearRecap = {
  year: '2026', bookCount: 37, readerCount: 5, books: [book(1), book(2)],
  top: { book: book(1), readers: 5, everyone: true }, mine: { count: 9, rank: 2 },
}
const next = () => fireEvent.click(screen.getByRole('button', { name: t('recap.tap') }))

describe('RecapStory', () => {
  it('네 장면을 누르는 대로 넘기고, 마지막에서 누르면 닫힌다', () => {
    const onClose = vi.fn()
    render(<RecapStory recap={recap} myName="보리" handoffs={41} onClose={onClose} />)
    expect(screen.getByText('37')).toBeInTheDocument()
    expect(screen.getByText(t('recap.s1.lead', { year: '2026' }))).toBeInTheDocument()
    next()
    expect(screen.getByText(t('recap.s2.stats', { books: 37, people: 5, handoffs: 41 }))).toBeInTheDocument()
    next()
    expect(screen.getByText(t('recap.s3.everyone'))).toBeInTheDocument()
    expect(screen.getAllByText('책1').length).toBeGreaterThan(0)
    next()
    expect(screen.getByText('9')).toBeInTheDocument()
    expect(screen.getByText(t('recap.s4.tail', { rank: 2 }))).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    next()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('✕ 와 Escape 로 닫는다', () => {
    const onClose = vi.fn()
    render(<RecapStory recap={recap} myName="보리" handoffs={null} onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: t('recap.close') }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('주고받은 횟수를 아직 모르면 짧은 문구, 내가 0권이면 안내', () => {
    render(<RecapStory recap={{ ...recap, top: { book: book(1), readers: 2, everyone: false }, mine: { count: 0, rank: null } }} myName="보리" handoffs={null} onClose={() => {}} />)
    next()
    expect(screen.getByText(t('recap.s2.statsShort', { books: 37, people: 5 }))).toBeInTheDocument()
    next()
    expect(screen.getByText(t('recap.s3.readers', { n: 2 }))).toBeInTheDocument()
    next()
    expect(screen.getByText(t('recap.s4.none'))).toBeInTheDocument()
  })
})
