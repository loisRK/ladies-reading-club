import { useState } from 'react'
import { Button, Note, Section } from '../../components/ui'
import { t, type MessageKey } from '../../i18n'

/** D2: x-safari-https:// 로 Safari 열기, D4: 주소 복사 */
export function SafariSection() {
  const [note, setNote] = useState<MessageKey | null>(null)
  const safariHref = `x-safari-https://${window.location.host}/check`

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/check`)
      setNote('check.safari.copied')
    } catch {
      setNote('check.common.failed')
    }
  }

  return (
    <Section title={t('check.safari.title')}>
      <div className="flex flex-wrap gap-2">
        <a
          href={safariHref}
          className="inline-flex min-h-11 items-center rounded-pill bg-primary px-4 text-on-primary"
        >
          {t('check.safari.open')}
        </a>
        <Button onClick={() => void onCopy()}>{t('check.safari.copy')}</Button>
      </div>
      {note && <Note>{t(note)}</Note>}
    </Section>
  )
}
