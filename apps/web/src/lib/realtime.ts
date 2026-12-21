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
