import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { NameField } from '../components/NameField'
import { PushControls } from '../components/PushControls'
import { ShippingForm } from '../components/ShippingForm'
import { Button, Note, Section } from '../components/ui'
import { t } from '../i18n'
import { finishOnboarding } from '../lib/members'
import { qk, useMe, useMyShipping } from '../lib/queries'

type Step = 'name' | 'push' | 'shipping'
const STEPS: Step[] = ['name', 'push', 'shipping']

/** 화면 C ③④⑤ 이름 → 알림 → 배송 정보. 항상 이름부터. 끝나면 finish_onboarding 후 입구 판정을 다시 한다. */
export function OnboardingSteps() {
  const qc = useQueryClient()
  const me = useMe()
  const shipping = useMyShipping()
  const [step, setStep] = useState<Step>('name')
  const [finishing, setFinishing] = useState(false)
  const [failed, setFailed] = useState(false)
  // 두 번 연속 눌러도 한 번만 부르도록 (state 는 다음 렌더 전엔 안 바뀌므로 ref 로 막는다)
  const inFlight = useRef(false)

  async function finish() {
    if (inFlight.current) return
    inFlight.current = true
    setFinishing(true)
    setFailed(false)
    try {
      await finishOnboarding()
      await qc.invalidateQueries({ queryKey: qk.me })
    } catch {
      setFailed(true)
    } finally {
      inFlight.current = false
      setFinishing(false)
    }
  }

  const next = () => setStep((s) => STEPS[STEPS.indexOf(s) + 1] ?? s)
  const index = STEPS.indexOf(step) + 1

  return (
    <main data-testid="onboarding-screen" className="mx-auto flex min-h-screen max-w-md flex-col gap-4 p-4">
      <p className="text-sm text-ink-2">{t('onboarding.step', { n: index, total: STEPS.length })}</p>
      {step === 'name' && (
        <Section title={t('name.title')}>
          <p>{t('name.prompt')}</p>
          {me.data ? (
            <NameField initial={me.data.displayName} onSaved={next} />
          ) : (
            <Note>{t('home.preparing')}</Note>
          )}
        </Section>
      )}
      {step === 'push' && (
        <Section title={t('push.title')}>
          <p>{t('push.prompt')}</p>
          <PushControls />
          <Button onClick={next}>{t('common.next')}</Button>
        </Section>
      )}
      {step === 'shipping' && (
        <Section title={t('shipping.title')}>
          <p>{t('shipping.intro')}</p>
          {shipping.isError ? (
            <Button onClick={() => void shipping.refetch()}>{t('common.retry')}</Button>
          ) : shipping.isPending ? (
            <Note>{t('home.preparing')}</Note>
          ) : (
            <ShippingForm
              initial={shipping.data ?? null}
              disabled={finishing}
              saveLabelKey="shipping.saveNext"
              onSaved={() => void finish()}
              onSkip={() => void finish()}
            />
          )}
          {finishing && <Note>{t('common.saving')}</Note>}
          {failed && <Note>{t('onboarding.finishFailed')}</Note>}
        </Section>
      )}
    </main>
  )
}
