import { buildLibrary, type Library } from '../domain/library'
import type { Database } from './database.types'
import { supabase } from './supabase'

export type EventRow = Database['public']['Tables']['events']['Row']

function client() {
  if (!supabase) throw new Error('supabase not configured')
  return supabase
}

/** 책·신청·읽은 기록·멤버를 한 번에 받아 계산해 둔다. 보관(ARCHIVED)된 책은 뺀다. */
export async function fetchLibrary(): Promise<Library> {
  const c = client()
  const [books, requests, reads, members] = await Promise.all([
    c.from('books').select('*').neq('status', 'ARCHIVED'),
    c.from('requests').select('*'),
    c.from('reads').select('*'),
    c.from('members').select('id, display_name, status'),
  ])
  for (const r of [books, requests, reads, members]) if (r.error) throw new Error(r.error.message)
  return buildLibrary({
    books: books.data ?? [],
    requests: requests.data ?? [],
    reads: reads.data ?? [],
    members: members.data ?? [],
  })
}

/** 한 책의 기록 (오래된 것부터). */
export async function fetchBookEvents(bookId: number): Promise<EventRow[]> {
  const { data, error } = await client().from('events').select('*').eq('book_id', bookId).order('created_at', { ascending: true })
  if (error) throw new Error(error.message)
  return data ?? []
}

/** 그해(서울 기준) 책을 주고받은 횟수 = [받았어요] 기록 수. 결산용 */
export async function fetchReceiveCount(year: string): Promise<number> {
  const next = String(Number(year) + 1)
  const { count, error } = await client()
    .from('events')
    .select('id', { count: 'exact', head: true })
    .eq('type', 'RECEIVE')
    .gte('created_at', `${year}-01-01T00:00:00+09:00`)
    .lt('created_at', `${next}-01-01T00:00:00+09:00`)
  if (error) throw new Error(error.message)
  return count ?? 0
}
