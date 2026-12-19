import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { normalizeShipping, validateShipping, type ShippingField } from '../domain/shipping'
import { t, type MessageKey } from '../i18n'
import { RpcError, saveShipping, type Shipping } from '../lib/members'
import { qk } from '../lib/queries'
import { Button, Note, inputClass } from './ui'

type Props = {
  initial: Shipping | null
  onSaved: () => void
  onSkip?: () => void
  skipLabelKey?: MessageKey
  /** 저장 버튼 문구 (기본: 저장). */
  saveLabelKey?: MessageKey
  /** 바깥에서 저장 이후 작업이 진행 중일 때 버튼을 잠근다. */
  disabled?: boolean
}

const FIELDS: { field: ShippingField; label: MessageKey; required: boolean }[] = [
  { field: 'recipientName', label: 'shipping.recipient', required: true },
  { field: 'phone', label: 'shipping.phone', required: true },
  { field: 'address', label: 'shipping.address', required: true },
  { field: 'addressDetail', label: 'shipping.addressDetail', required: false },
]

/** 배송 정보 네 칸. 값은 화면 밖으로 내보내거나 기록하지 않는다. */
export function ShippingForm({ initial, onSaved, onSkip, skipLabelKey = 'shipping.later', saveLabelKey = 'shipping.save', disabled = false }: Props) {
  const qc = useQueryClient()
  const [values, setValues] = useState({
    recipientName: initial?.recipientName ?? '',
    phone: initial?.phone ?? '',
    address: initial?.address ?? '',
    addressDetail: initial?.addressDetail ?? '',
  })
  const [badField, setBadField] = useState<ShippingField | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSave() {
    const input = normalizeShipping(values)
    const check = validateShipping(input)
    if (!check.ok) {
      setBadField(check.field)
      setFailure(null)
      return
    }
    setBadField(null)
    setBusy(true)
    setFailure(null)
    try {
      await saveShipping(input)
      await qc.invalidateQueries({ queryKey: qk.shipping })
      onSaved()
    } catch (e) {
      setFailure(t(e instanceof RpcError ? e.key : 'error.unknown'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {FIELDS.map(({ field, label }) => (
        <div key={field} className="flex flex-col gap-1">
          <label className="flex flex-col gap-1 text-sm">
            {t(label)}
            <input
              className={inputClass}
              value={values[field]}
              onChange={(e) => setValues((v) => ({ ...v, [field]: e.target.value }))}
              aria-invalid={badField === field}
              {...(field === 'phone' ? { inputMode: 'tel' as const, autoComplete: 'tel' } : {})}
              {...(field === 'address'
                ? { placeholder: t('shipping.addressPlaceholder'), autoComplete: 'street-address' }
                : {})}
            />
          </label>
          {field === 'address' && <p className="text-sm text-ink-2">{t('shipping.addressHint')}</p>}
          {badField === field && <Note>{t(`shipping.error.${field}`)}</Note>}
        </div>
      ))}
      {failure && <Note>{failure}</Note>}
      <Button onClick={() => void onSave()} disabled={busy || disabled}>
        {t(saveLabelKey)}
      </Button>
      {onSkip && (
        <Button className="bg-indigo text-ink" onClick={onSkip} disabled={busy || disabled}>
          {t(skipLabelKey)}
        </Button>
      )}
    </div>
  )
}
