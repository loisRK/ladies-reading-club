import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { t, type MessageKey } from '../i18n'
import { qk } from '../lib/queries'
import { RpcError } from '../lib/rpc'

/**
 * 책 하나에 대한 RPC 실행 한 곳. 잠금(연타 방지)·진행 중·오류·완료 문구를 맡는다.
 * 오류 문구는 RPC 자체가 실패했을 때만. 성공 뒤 새로고침이 실패해도 오류로 보이지 않는다.
 */
export function useBookAction(bookId: number) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  // state 만으로는 같은 틱의 두 번째 클릭을 못 막는다.
  const locked = useRef(false)

  function reset() {
    setFailure(null)
    setDone(null)
  }

  /** 성공하면 true. 이미 실행 중이면 아무것도 안 하고 false. */
  async function run(call: () => Promise<void>, doneKey?: MessageKey): Promise<boolean> {
    if (locked.current) return false
    locked.current = true
    setBusy(true)
    reset()
    try {
      try {
        await call()
      } catch (e) {
        setFailure(t(e instanceof RpcError ? e.key : 'error.unknown'))
        return false
      }
      if (doneKey) setDone(t(doneKey))
      // 이미 성공한 일이라, 새로고침 실패는 보여 주지 않는다 (다시 누르면 중복 실행될 수 있음).
      // 화면이 새 상태로 바뀔 때까지 잠금을 유지한다.
      await Promise.all([qk.library, qk.bookEvents(bookId)].map((queryKey) => qc.invalidateQueries({ queryKey }))).catch(
        () => undefined,
      )
    } finally {
      locked.current = false
      setBusy(false)
    }
    return true
  }

  const announce = (key: MessageKey) => setDone(t(key))

  return { busy, failure, done, run, reset, announce }
}
