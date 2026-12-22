import type { FoundBook } from '../domain/register'
import { callFunction } from './functions'

/** 책 찾기 (정보나루·국중도 함께). 실패하면 오류 코드를 메시지로 던진다. */
export async function searchBooks(query: string): Promise<FoundBook[]> {
  const r = await callFunction<{ results: FoundBook[] }>('book-search', { mode: 'find', query })
  if (!r.ok) throw new Error(r.code)
  return r.data.results
}
