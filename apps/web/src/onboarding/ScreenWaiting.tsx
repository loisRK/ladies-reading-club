import { useState } from 'react'
import { NameField } from '../components/NameField'
import { PushControls } from '../components/PushControls'
import { ShippingForm } from '../components/ShippingForm'
import { SignOutButton } from '../components/SignOutButton'
import { Button, Note, Section } from '../components/ui'
import { t } from '../i18n'
import { useMe, useMyShipping } from '../lib/queries'
import { BigTitle, ProgressDots, TOTAL_STEPS } from './ui'

/** 화면 C ⑥ 승인 대기. 승인은 입구(EntryGate)가 Realtime 으로 알아채서 화면을 바꾼다. 책장·현황으로 가는 길은 없다. */
export function ScreenWaiting() {
  const me = useMe()
  const shipping = useMyShipping()
  const [editShipping, setEditShipping] = useState(false)
  const [editName, setEditName] = useState(false)

  return (
    <main data-testid="waiting-screen" className="mx-auto flex min-h-screen max-w-md flex-col gap-4 p-5 pt-6">
      <ProgressDots n={TOTAL_STEPS} total={TOTAL_STEPS} />
      <div className="mt-8 mb-4 flex flex-col items-center gap-3 text-center">
        <p aria-hidden="true" className="text-[72px] leading-none">⏳</p>
        <BigTitle size="lg">{t('waiting.title')}</BigTitle>
        <p className="whitespace-pre-line text-ink-2">{t('waiting.body')}</p>
      </div>

      <Section title={t('push.title')}>
        <PushControls />
      </Section>

      <Section title={t('shipping.title')}>
        {editShipping ? (
          shipping.isError ? (
            <>
              <Note>{t('error.unknown')}</Note>
              <Button onClick={() => void shipping.refetch()}>{t('common.retry')}</Button>
            </>
          ) : shipping.isPending ? (
            <Note>{t('home.preparing')}</Note>
          ) : (
            <ShippingForm
              initial={shipping.data ?? null}
              onSaved={() => setEditShipping(false)}
              onSkip={() => setEditShipping(false)}
              skipLabelKey="common.close"
            />
          )
        ) : (
          <Button onClick={() => setEditShipping(true)}>{t('waiting.editShipping')}</Button>
        )}
      </Section>

      <Section title={t('name.title')}>
        {editName && me.data ? (
          <NameField initial={me.data.displayName} onSaved={() => setEditName(false)} />
        ) : (
          <Button onClick={() => setEditName(true)} disabled={!me.data}>
            {t('waiting.editName')}
          </Button>
        )}
      </Section>

      <SignOutButton />
    </main>
  )
}
