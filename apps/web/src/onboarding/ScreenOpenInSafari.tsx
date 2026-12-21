import { useState } from 'react'
import { Button, Note, Section } from '../components/ui'
import { t, type MessageKey } from '../i18n'
import type { Env } from './env'
import { FigureBottomRightDots, FigurePasteInSafari, FigureTopRightDots } from './figures'
import { SAFARI_SCHEME_BUTTON } from './flags'

type Props = {
  /** A: 인스타·카카오톡 같은 앱 안에서 열림 / A_PRIME: iOS 의 Safari 가 아닌 다른 앱에서 열림 */
  variant: 'A' | 'A_PRIME'
  inApp: Env['inApp']
  oldIos: boolean
}

type Menu = { descKey: MessageKey; stepKey: MessageKey; figure: 'top' | 'bottom' }
const MENU: Record<'instagram' | 'kakaotalk' | 'other', Menu> = {
  instagram: { descKey: 'install.a.desc.instagram', stepKey: 'install.a.menu1.instagram', figure: 'top' },
  kakaotalk: { descKey: 'install.a.desc.kakaotalk', stepKey: 'install.a.menu1.kakaotalk', figure: 'bottom' },
  other: { descKey: 'install.a.desc.other', stepKey: 'install.a.menu1.other', figure: 'top' },
}

/** 화면 A·A′ — "Safari 로 열어 주세요". */
export function ScreenOpenInSafari({ variant, inApp, oldIos }: Props) {
  const [copyNote, setCopyNote] = useState<MessageKey | null>(null)
  const prime = variant === 'A_PRIME'
  const menu = MENU[inApp === 'instagram' || inApp === 'kakaotalk' ? inApp : 'other']

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(location.href)
      setCopyNote('install.a.copied')
    } catch {
      setCopyNote('install.a.copyFailed')
    }
  }

  return (
    <main data-testid="install-screen" data-screen={variant} className="flex min-h-screen flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold">{t(prime ? 'install.a.titlePrime' : 'install.a.title')}</h1>
      <p className="text-ink-2">{t(prime ? 'install.a.descPrime' : menu.descKey)}</p>
      {oldIos && <Note>{t('install.oldIos')}</Note>}

      {!prime && SAFARI_SCHEME_BUTTON && (
        <Section title={t('install.a.method1')}>
          <a
            href={`x-safari-${location.href}`}
            className="flex min-h-11 items-center justify-center rounded-pill bg-primary px-4 text-on-primary"
          >
            {t('install.a.openSafari')}
          </a>
        </Section>
      )}

      {!prime && (
        <Section title={t('install.a.method2')}>
          <ol className="flex flex-col gap-3">
            <li className="flex flex-col gap-2">
              <p className="flex gap-2">
                <span aria-hidden="true">①</span>
                <span>{t(menu.stepKey)}</span>
              </p>
              {menu.figure === 'top' ? <FigureTopRightDots /> : <FigureBottomRightDots />}
            </li>
            <li className="flex gap-2">
              <span aria-hidden="true">②</span>
              <span>{t('install.a.menu2')}</span>
            </li>
          </ol>
          <p className="text-xs text-ink-3">{t('install.a.menuNote')}</p>
        </Section>
      )}

      <Section title={t(prime ? 'install.a.method3Only' : 'install.a.method3')}>
        <Button onClick={() => void onCopy()}>{t('install.a.copy')}</Button>
        {copyNote && <Note>{t(copyNote)}</Note>}
        <p>{t('install.a.paste')}</p>
        <FigurePasteInSafari />
      </Section>

      <details className="text-sm text-ink-2">
        <summary className="flex min-h-11 cursor-pointer items-center">{t('install.a.why')}</summary>
        <p className="pb-3">{t('install.a.whyBody')}</p>
      </details>
    </main>
  )
}
