import { describe, expect, it } from 'vitest'
import { nextReceiver } from './queue'
import type { BookState } from './types'

function state(partial: Partial<BookState['book']>, queue: string[]): BookState {
  return {
    book: { status: 'READING', owner: '보리', holder: '모모', passTo: null, isbn: 'A', ...partial },
    queue,
    readers: {},
    otherBooks: [],
  }
}

describe('nextReceiver', () => {
  it('대기열 첫 사람', () => {
    expect(nextReceiver(state({}, ['두부', '콩이']))).toBe('두부')
  })

  it('pass_to가 대기열 맨 앞이어도 건너뛴다', () => {
    expect(nextReceiver(state({ status: 'READY_TO_PASS', passTo: '두부' }, ['두부', '콩이']))).toBe('콩이')
  })

  it('보유자는 건너뛴다', () => {
    expect(nextReceiver(state({ holder: '두부' }, ['두부', '콩이']))).toBe('콩이')
  })

  it('빈 대기열이면 null', () => {
    expect(nextReceiver(state({}, []))).toBeNull()
  })

  it('pass_to와 보유자뿐이면 null', () => {
    expect(nextReceiver(state({ status: 'READY_TO_PASS', passTo: '두부' }, ['두부', '모모']))).toBeNull()
  })
})
