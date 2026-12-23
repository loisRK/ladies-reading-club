import { useState } from 'react'
import { Note } from '../components/ui'
import { t, type MessageKey } from '../i18n'
import type { Env } from './env'
import { FigureBottomRightDots, FigurePasteInSafari, FigureTopRightDots } from './figures'
import { SAFARI_SCHEME_BUTTON } from './flags'
import { Accordion, BigTitle, MethodCard } from './ui'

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
    <main data-testid="install-screen" data-screen={variant} className="flex min-h-screen flex-col gap-4 p-5 pt-8">
      <div className="flex flex-col gap-2">
        {!prime && <p className="text-sm font-extrabold tracking-wider text-green uppercase">{t('install.a.eyebrow')}</p>}
        <BigTitle>{t(prime ? 'install.a.titlePrime' : 'install.a.title')}</BigTitle>
        <p className="mt-1 text-ink-2">{t(prime ? 'install.a.descPrime' : menu.descKey)}</p>
      </div>
      {oldIos && <Note>{t('install.oldIos')}</Note>}

      {!prime && SAFARI_SCHEME_BUTTON && (
        <MethodCard tag={t('install.a.method1')} title={t('install.a.method1Title')}>
          <a
            href={`x-safari-${location.href}`}
            className="flex min-h-12 items-center justify-center rounded-pill bg-green px-4 font-extrabold text-ink-dark"
          >
            {t('install.a.openSafari')}
          </a>
        </MethodCard>
      )}

      {!prime && (
        <MethodCard tag={t('install.a.method2')}>
          <ol className="flex flex-col gap-3">
            <li className="flex flex-col gap-2">
              <p className="flex items-start gap-3 font-semibold">
                <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-extrabold text-on-primary">1</span>
                <span className="pt-0.5">{t(menu.stepKey)}</span>
              </p>
              {menu.figure === 'top' ? <FigureTopRightDots /> : <FigureBottomRightDots />}
            </li>
            <li className="flex items-start gap-3 font-semibold">
              <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-extrabold text-on-primary">2</span>
              <span className="pt-0.5">{t('install.a.menu2')}</span>
            </li>
          </ol>
          <p className="text-xs text-ink-3">{t('install.a.menuNote')}</p>
        </MethodCard>
      )}

      <MethodCard tag={t(prime ? 'install.a.method3Only' : 'install.a.method3')}>
        <p className="text-sm text-ink-2">{t('install.a.paste')}</p>
        <button type="button" onClick={() => void onCopy()} className="min-h-12 rounded-pill bg-indigo-2 px-4 font-bold">
          {t('install.a.copy')}
        </button>
        {copyNote && <Note>{t(copyNote)}</Note>}
        <FigurePasteInSafari />
      </MethodCard>

      <Accordion summary={t('install.a.why')}>
        <p>{t('install.a.whyBody')}</p>
      </Accordion>
    </main>
  )
}
