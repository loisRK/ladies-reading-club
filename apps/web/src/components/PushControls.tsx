import { useState } from 'react'
import { t, type MessageKey } from '../i18n'
import { markPushReceived } from '../lib/auth'
import { enablePush, sendTestPush } from '../lib/push'
import { Button, Note } from './ui'

type Status = 'on' | 'off' | 'denied' | 'unsupported'

function initialStatus(): Status {
  if (typeof Notification === 'undefined') return 'unsupported'
  if (Notification.permission === 'granted') return 'on'
  if (Notification.permission === 'denied') return 'denied'
  return 'off'
}

/** 설정 → 알림 → 교환독서 안내 그림. 색은 토큰만. */
function DeniedFigure() {
  return (
    <svg
      data-testid="push-denied-figure"
      role="img"
      aria-label={t('push.fig.alt')}
      viewBox="0 0 160 90"
      className="h-auto w-full max-w-60 rounded-md bg-onyx text-ink"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="20" y="14" width="120" height="16" rx="4" />
      <rect x="20" y="38" width="120" height="16" rx="4" className="text-primary" />
      <rect x="20" y="62" width="120" height="16" rx="4" />
      <rect x="116" y="42" width="18" height="8" rx="4" fill="currentColor" className="text-primary" />
    </svg>
  )
}

/** 알림 상태 + [알림 켜기] 또는 [테스트 알림 보내기] → "알림 왔나요?" [받았어요]. 로그인한 상태에서만 쓴다. */
export function PushControls() {
  const [status, setStatus] = useState<Status>(initialStatus)
  const [busy, setBusy] = useState(false)
  const [asked, setAsked] = useState(false)
  const [note, setNote] = useState<MessageKey | null>(null)

  async function run(action: () => Promise<MessageKey | null>) {
    setBusy(true)
    setNote(null)
    try {
      setNote(await action())
    } catch {
      setNote('push.failed')
    } finally {
      setBusy(false)
    }
  }

  // 테스트 알림 한 번 → 0개 기기면 다시 켜 달라고, 아니면 "알림 왔나요?" 를 묻는다.
  async function sendTestAndAsk(): Promise<MessageKey | null> {
    const counts = await sendTestPush(0)
    if (counts.sent === 0) {
      setStatus('off')
      setAsked(false)
      return 'push.noDevice'
    }
    setAsked(true)
    return null
  }

  const onEnable = () =>
    run(async () => {
      const result = await enablePush()
      if (result === 'subscribed') {
        setStatus('on')
        return sendTestAndAsk() // 켜자마자 테스트 알림을 자동으로 한 번 보낸다
      }
      if (result === 'denied') {
        setStatus('denied')
        return null
      }
      if (result === 'unsupported') {
        setStatus('unsupported')
        return null
      }
      return result === 'needs_login' ? 'push.needsLogin' : 'push.dismissedHelp'
    })

  const onSendTest = () => run(sendTestAndAsk)

  const onReceived = () =>
    run(async () => {
      await markPushReceived()
      setAsked(false)
      return 'push.receivedSaved'
    })

  const label: Record<Status, MessageKey> = {
    on: 'push.status.on',
    off: 'push.status.off',
    denied: 'push.status.off',
    unsupported: 'push.status.unsupported',
  }

  return (
    <div className="flex flex-col gap-3">
      <p>{t(label[status])}</p>
      {status === 'off' && (
        <Button onClick={() => void onEnable()} disabled={busy}>
          {t('push.enable')}
        </Button>
      )}
      {status === 'denied' && (
        <>
          <Note>{t('push.deniedHelp')}</Note>
          <DeniedFigure />
        </>
      )}
      {status === 'on' && (
        <Button onClick={() => void onSendTest()} disabled={busy}>
          {t('push.sendTest')}
        </Button>
      )}
      {asked && (
        <div className="flex flex-col gap-2">
          <p>{t('push.didItArrive')}</p>
          <Button onClick={() => void onReceived()} disabled={busy}>
            {t('push.received')}
          </Button>
        </div>
      )}
      {note && <Note>{t(note)}</Note>}
    </div>
  )
}
