import { supabase } from './supabase'

/** members 표가 바뀌면 알려 준다. 해제 함수를 돌려준다. */
export function subscribeMembers(onChange: () => void): () => void {
  const client = supabase
  if (!client) return () => {}
  const channel = client
    .channel(`members-changes-${crypto.randomUUID()}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'members' }, () => onChange())
    .subscribe()
  return () => {
    void client.removeChannel(channel)
  }
}

export type LibraryChange = { table: 'books' | 'requests' | 'reads' | 'events'; bookId: number | null }

type Payload = { new: Record<string, unknown>; old: Record<string, unknown> }

function pickBookId(table: LibraryChange['table'], p: Payload): number | null {
  const key = table === 'books' ? 'id' : 'book_id'
  const v = p.new[key] ?? p.old[key]
  return typeof v === 'number' ? v : null
}

/** 책·신청·읽은 기록·기록 표가 바뀌면 알려 준다. 해제 함수를 돌려준다. */
export function subscribeLibrary(onChange: (c: LibraryChange) => void): () => void {
  const client = supabase
  if (!client) return () => {}
  let channel = client.channel(`library-changes-${crypto.randomUUID()}`)
  for (const table of ['books', 'requests', 'reads', 'events'] as const) {
    channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, (p) =>
      onChange({ table, bookId: pickBookId(table, p as unknown as Payload) }),
    )
  }
  channel.subscribe()
  return () => {
    void client.removeChannel(channel)
  }
}
