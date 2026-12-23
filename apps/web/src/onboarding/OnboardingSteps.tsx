import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { NameField } from '../components/NameField'
import { PushControls } from '../components/PushControls'
import { ShippingForm } from '../components/ShippingForm'
import { Button, Note } from '../components/ui'
import { t } from '../i18n'
import { finishOnboarding } from '../lib/members'
import { qk, useMe, useMyShipping } from '../lib/queries'
import { BigTitle, ProgressDots, TOTAL_STEPS } from './ui'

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
    <main data-testid="onboarding-screen" className="mx-auto flex min-h-screen max-w-md flex-col gap-5 p-5 pt-6">
      {/* 로그인이 1번째라 이름부터 2번째 */}
      <ProgressDots n={index + 1} total={TOTAL_STEPS} />
      {step === 'name' && (
        <section aria-label={t('name.title')} className="flex flex-col gap-4">
          <BigTitle size="lg">{t('name.prompt')}</BigTitle>
          <p className="text-ink-2">{t('onboarding.nameHint')}</p>
          {me.data ? (
            <NameField initial={me.data.displayName} onSaved={next} />
          ) : (
            <Note>{t('home.preparing')}</Note>
          )}
          <p className="text-xs text-ink-3">{t('onboarding.nameLater')}</p>
        </section>
      )}
      {step === 'push' && (
        <section aria-label={t('push.title')} className="flex flex-col gap-4">
          <h2 className="sr-only">{t('push.title')}</h2>
          <p aria-hidden="true" className="mt-4 text-center text-[84px] leading-none motion-safe:animate-bounce">🔔</p>
          <BigTitle size="lg" className="text-center">{t('push.prompt')}</BigTitle>
          <div aria-hidden="true" className="flex items-center gap-2.5 rounded-[20px] bg-ink px-3.5 py-3 text-ink-dark">
            <span className="grid size-[38px] shrink-0 place-items-center rounded-[9px] bg-[image:var(--grad)]">📚</span>
            <span className="flex flex-col text-sm">
              <b>{t('app.name')}</b>
              {t('onboarding.pushSample')}
            </span>
          </div>
          <PushControls />
          <Button onClick={next}>{t('common.next')}</Button>
        </section>
      )}
      {step === 'shipping' && (
        <section aria-label={t('shipping.title')} className="flex flex-col gap-4">
          <BigTitle size="lg">{t('shipping.title')}</BigTitle>
          <p className="text-ink-2">{t('shipping.intro')}</p>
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
        </section>
      )}
    </main>
  )
}
