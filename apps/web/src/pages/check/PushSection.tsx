import { useState } from 'react'
import { Button, Note, Section } from '../../components/ui'
import { t } from '../../i18n'
import { markPushReceived } from '../../lib/auth'
import { enablePush, sendTestPush, setBadge, type PushCounts } from '../../lib/push'

type Props = {
  loggedIn: boolean
  disabled: boolean
  /** VAPID 공개키가 없을 때: [알림 켜기]만 끈다 */
  enableDisabled: boolean
  pushCapable: boolean
  oldIos: boolean
  onPushed: (counts: PushCounts) => void
  onPermissionChange: () => void
}

function statusOf(e: unknown): number | undefined {
  const status = (e as { status?: unknown } | null)?.status
  return typeof status === 'number' ? status : undefined
}

function sentText(c: PushCounts): string {
  if (c.sent === 0 && c.failed === 0) return t('check.push.noDevice')
  const sent = t('check.push.sentCount', { n: c.sent })
  return c.failed > 0 ? `${sent} · ${t('check.push.someFailed', { n: c.failed })}` : sent
}

export function PushSection({ loggedIn, disabled, enableDisabled, pushCapable, oldIos, onPushed, onPermissionChange }: Props) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [badgeNote, setBadgeNote] = useState<string | null>(null)
  const fromPush = new URLSearchParams(window.location.search).get('from') === 'push'
  const badgeSupported = typeof navigator.setAppBadge === 'function'
  const off = disabled || !loggedIn || busy

  async function run(action: () => Promise<string>) {
    setBusy(true)
    setNote(null)
    try {
      setNote(await action())
    } catch (e) {
      setNote(t(statusOf(e) === 401 ? 'check.auth.needsLogin' : 'check.common.failed'))
    } finally {
      setBusy(false)
    }
  }

  const onEnable = () =>
    run(async () => {
      // 이미 거절됐으면 허용 팝업을 다시 부르지 않고 설정 안내만 (iOS 는 다시 묻지 않는다)
      if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
        return t('check.push.deniedHelp')
      }
      const result = await enablePush()
      onPermissionChange()
      if (result === 'subscribed') return t('check.push.subscribed')
      if (result === 'denied') return t('check.push.deniedHelp')
      if (result === 'dismissed') return t('check.push.dismissedHelp')
      if (result === 'needs_login') return t('check.push.needsLogin')
      return t('check.push.unsupported')
    })

  const onSend = (delay: 0 | 10) =>
    run(async () => {
      setNote(t(delay === 10 ? 'check.push.waiting' : 'check.push.sending'))
      const counts = await sendTestPush(delay)
      onPushed(counts)
      return sentText(counts)
    })

  const onReceived = () =>
    run(async () => {
      await markPushReceived()
      return t('check.push.receivedSaved')
    })

  async function onBadge(n: number) {
    try {
      const r = await setBadge(n)
      setBadgeNote(t(r === 'ok' ? 'check.badge.done' : 'check.badge.unsupported'))
    } catch {
      setBadgeNote(t('check.common.failed'))
    }
  }

  return (
    <Section title={t('check.push.title')}>
      {fromPush && <Note>{t('check.push.fromPush')}</Note>}
      {!loggedIn && <Note>{t('check.push.needsLogin')}</Note>}
      {oldIos && <Note>{t('check.push.oldIos')}</Note>}
      {!oldIos && !pushCapable && <Note>{t('check.push.notCapable')}</Note>}
      <Button onClick={() => void onEnable()} disabled={off || enableDisabled}>
        {t('check.push.enable')}
      </Button>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void onSend(0)} disabled={off}>
          {t('check.push.sendNow')}
        </Button>
        <Button onClick={() => void onSend(10)} disabled={off}>
          {t('check.push.sendLater')}
        </Button>
        <Button onClick={() => void onReceived()} disabled={off}>
          {t('check.push.received')}
        </Button>
      </div>
      {note && <Note>{note}</Note>}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void onBadge(3)} disabled={!badgeSupported}>
          {t('check.badge.set3')}
        </Button>
        <Button onClick={() => void onBadge(0)} disabled={!badgeSupported}>
          {t('check.badge.clear')}
        </Button>
      </div>
      {!badgeSupported && <Note>{t('check.badge.unsupported')}</Note>}
      {badgeNote && <Note>{badgeNote}</Note>}
    </Section>
  )
}
