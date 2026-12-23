import { afterEach, describe, expect, it, vi } from 'vitest'
import { readShelfView, saveShelfView } from './shelfView'

describe('shelfView', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('저장값이 없으면 표지', () => {
    expect(readShelfView()).toBe('cover')
  })

  it('저장한 값을 돌려 준다', () => {
    saveShelfView('spine')
    expect(readShelfView()).toBe('spine')
    saveShelfView('stack')
    expect(readShelfView()).toBe('stack')
  })

  it('알 수 없는 값이면 표지', () => {
    localStorage.setItem('shelf.view', 'grid')
    expect(readShelfView()).toBe('cover')
  })

  it('읽다가 오류가 나면 표지', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(readShelfView()).toBe('cover')
  })

  it('저장하다 오류가 나도 던지지 않는다', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    expect(() => saveShelfView('spine')).not.toThrow()
  })
})
