import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { MyShelf } from '../components/MyShelf'
import { NameField } from '../components/NameField'
import { PushControls } from '../components/PushControls'
import { ShippingForm } from '../components/ShippingForm'
import { SignOutButton } from '../components/SignOutButton'
import { Button, Note, Section } from '../components/ui'
import { t } from '../i18n'
import { RpcError, clearShipping, type Shipping } from '../lib/members'
import { qk, useMe, useMyShipping } from '../lib/queries'
import { PageTitle } from '../components/PageTitle'

type Mode = 'view' | 'edit' | 'confirmClear'

function ShippingSection() {
  const qc = useQueryClient()
  const q = useMyShipping()
  const [mode, setMode] = useState<Mode>('view')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  async function onClear() {
    setBusy(true)
    setFailure(null)
    try {
      await clearShipping()
      await qc.invalidateQueries({ queryKey: qk.shipping })
      setMode('view')
    } catch (e) {
      setFailure(t(e instanceof RpcError ? e.key : 'error.unknown'))
    } finally {
      setBusy(false)
    }
  }

  let body
  if (q.isPending) {
    body = <Note>{t('common.loading')}</Note>
  } else if (q.isError) {
    // 못 불러왔을 때 빈 폼을 열면 저장하다가 기존 주소를 덮어쓴다 → 다시 해 보기만 보인다.
    body = (
      <>
        <Note>{t('error.unknown')}</Note>
        <Button onClick={() => void q.refetch()}>{t('common.retry')}</Button>
      </>
    )
  } else if (mode === 'edit') {
    body = (
      <ShippingForm
        initial={q.data}
        onSaved={() => setMode('view')}
        onSkip={() => setMode('view')}
        skipLabelKey="common.cancel"
      />
    )
  } else if (q.data === null) {
    body = (
      <>
        <Note>{t('me.shipping.none')}</Note>
        <Button onClick={() => setMode('edit')}>{t('me.shipping.add')}</Button>
      </>
    )
  } else {
    body = (
      <>
        <ShippingSummary value={q.data} />
        {mode === 'confirmClear' ? (
          <>
            <Note>{t('me.shipping.clearAsk')}</Note>
            <div className="flex gap-2">
              <Button onClick={() => void onClear()} disabled={busy}>
                {t('me.shipping.clearConfirm')}
              </Button>
              <Button className="bg-canvas text-ink" onClick={() => setMode('view')} disabled={busy}>
                {t('common.cancel')}
              </Button>
            </div>
          </>
        ) : (
          <div className="flex gap-2">
            <Button onClick={() => setMode('edit')}>{t('me.shipping.edit')}</Button>
            <Button className="bg-canvas text-ink" onClick={() => setMode('confirmClear')}>
              {t('me.shipping.clear')}
            </Button>
          </div>
        )}
      </>
    )
  }

  return (
    <Section title={t('shipping.title')}>
      {body}
      {failure && <Note>{failure}</Note>}
    </Section>
  )
}

/** 화면에만 그린다. 값은 어디에도 기록하지 않는다. */
function ShippingSummary({ value }: { value: Shipping }) {
  return (
    <div data-testid="shipping-summary" className="flex flex-col gap-1 text-sm">
      <p>{value.recipientName}</p>
      <p>{value.phone}</p>
      <p>
        {value.address}
        {value.addressDetail ? ` ${value.addressDetail}` : ''}
      </p>
    </div>
  )
}

export function Me() {
  const me = useMe()
  return (
    <main data-testid="me-page" className="flex flex-col gap-4 p-4">
      <PageTitle title={t('me.title')} />
      <MyShelf />
      {me.data && (
        <Section title={t('name.title')}>
          <NameField initial={me.data.displayName} onSaved={() => undefined} />
        </Section>
      )}
      <Section title={t('push.title')}>
        <PushControls />
      </Section>
      <ShippingSection />
      {me.data?.role === 'admin' && (
        <Link to="/admin" className="inline-flex min-h-11 items-center justify-center rounded-pill bg-indigo px-4 text-ink">
          {t('me.admin')}
        </Link>
      )}
      <SignOutButton />
    </main>
  )
}
