export type ShelfView = 'cover' | 'spine' | 'stack'

const KEY = 'shelf.view'

/** 마지막에 고른 책장 보기. 저장값이 없거나 이상하거나 저장소가 막혀 있으면 표지. */
export function readShelfView(): ShelfView {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'spine' || v === 'stack' ? v : 'cover'
  } catch {
    return 'cover'
  }
}

export function saveShelfView(v: ShelfView): void {
  try {
    localStorage.setItem(KEY, v)
  } catch {
    // 저장이 안 되면 이번 화면에서만 적용
  }
}
