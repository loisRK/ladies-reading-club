import { useState } from 'react'
import { shippingCopyText } from '../domain/shipping'
import { t, type MessageKey } from '../i18n'
import { withSubject } from '../i18n/particle'
import type { Shipping } from '../lib/members'
import { Button, Note } from './ui'

function Row({ label, value }: { label: MessageKey; value: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-sm text-ink-2">{t(label)}</dt>
      <dd className="select-text text-ink">{value}</dd>
    </div>
  )
}

/** 보낼 책 카드 안의 받는 사람 배송 정보 + [주소 복사]. */
export function ShippingBlock({ name, shipping }: { name: string; shipping: Shipping | null }) {
  const [result, setResult] = useState<'copied' | 'failed' | null>(null)

  if (shipping === null) {
    return <Note>{t('home.noAddress', { name, nameSubj: withSubject(name) })}</Note>
  }

  async function copy(s: Shipping) {
    try {
      const write = navigator.clipboard?.writeText
      if (!write) throw new Error('no clipboard')
      await navigator.clipboard.writeText(shippingCopyText(s))
      setResult('copied')
    } catch {
      setResult('failed')
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <dl className="flex flex-col gap-2">
        <Row label="shipping.recipient" value={shipping.recipientName} />
        <Row label="shipping.phone" value={shipping.phone} />
        <Row label="shipping.address" value={shipping.address} />
        {shipping.addressDetail && <Row label="shipping.addressDetail" value={shipping.addressDetail} />}
      </dl>
      <Button className="w-full" onClick={() => void copy(shipping)}>{t('home.copyAddress')}</Button>
      <div role="status">
        {result && <p className="text-sm text-ink-2">{t(result === 'copied' ? 'home.copied' : 'home.copyFailed')}</p>}
      </div>
    </div>
  )
}
