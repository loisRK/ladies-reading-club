import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { t } from '../i18n'
import { RpcError, updateDisplayName } from '../lib/members'
import { qk } from '../lib/queries'
import { Button, Note, inputClass } from './ui'

const MAX = 20

/** 표시 이름 입력 (1~20자). 저장하면 onSaved. */
export function NameField({ initial, onSaved }: { initial: string; onSaved: () => void }) {
  const qc = useQueryClient()
  const [name, setName] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSave() {
    const trimmed = name.trim()
    const length = [...trimmed].length
    if (length < 1 || length > MAX) {
      setError(t('name.invalid'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      await updateDisplayName(trimmed)
      await qc.invalidateQueries({ queryKey: qk.me })
      onSaved()
    } catch (e) {
      setError(t(e instanceof RpcError ? e.key : 'error.unknown'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        {t('name.label')}
        <input
          className={inputClass}
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={error !== null}
          autoComplete="nickname"
        />
      </label>
      {error && <Note>{error}</Note>}
      <Button onClick={() => void onSave()} disabled={busy}>
        {t('name.save')}
      </Button>
    </div>
  )
}
