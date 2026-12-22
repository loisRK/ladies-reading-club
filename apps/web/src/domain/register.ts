import type { RegisterInfoInput } from './bookInfo'
import type { LibraryBook } from './library'

export type { RegisterMode } from './types'

/** book-search find 모드 응답의 한 줄. supabase/functions/_shared/book-find.ts 의 FoundBook 과 같은 모양. */
export type FoundBook = {
  isbn13: string | null
  title: string
  author: string | null
  publisher: string | null
  coverUrl: string | null
  pubYear: string | null
}

/** 이미 모임에 있는 책인가 (ISBN 이 같은 책). isbn 이 없으면 알 수 없으니 false. */
export const inClub = (books: LibraryBook[], isbn: string | null): boolean =>
  isbn !== null && books.some((b) => b.state.book.isbn === isbn)

export const fromFound = (f: FoundBook): RegisterInfoInput => ({
  isbn: f.isbn13,
  title: f.title,
  author: f.author,
  publisher: f.publisher,
  coverUrl: f.coverUrl,
})

/** 정규화(공백 정리, 빈칸 → null)는 registerBook 이 한다. */
export const fromManual = (v: { title: string; author: string; publisher: string }): RegisterInfoInput => ({
  isbn: null,
  title: v.title,
  author: v.author,
  publisher: v.publisher,
  coverUrl: null,
})
