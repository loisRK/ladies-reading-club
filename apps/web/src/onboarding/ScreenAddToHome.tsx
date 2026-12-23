import { Note } from '../components/ui'
import { t } from '../i18n'
import {
  ArrowDown,
  FigureAddButton,
  FigureAddToHomeRow,
  FigureHomeIcon,
  FigureShareMenu,
  FigureShareToolbar,
} from './figures'
import { Accordion, AppIcon, BigTitle, StepRow } from './ui'

type Props = {
  shareStyle: 'toolbar' | 'menu'
  oldIos: boolean
  /** "추가하지 않고 그냥 볼게요" — 저장·화면 다시 정하기는 EntryGate 가 한다. */
  onSkip: () => void
}

/** 화면 B — Safari 에서 홈 화면에 추가하는 방법. 로그인 버튼은 두지 않는다(저장 공간이 달라서 홈 화면 앱에서 로그인). */
export function ScreenAddToHome({ shareStyle, oldIos, onSkip }: Props) {
  const toolbar = shareStyle === 'toolbar'
  const steps = [
    { text: t(toolbar ? 'install.b.step1.toolbar' : 'install.b.step1.menu'), figure: toolbar ? <FigureShareToolbar /> : <FigureShareMenu /> },
    { text: t('install.b.step2'), figure: <FigureAddToHomeRow /> },
    { text: t('install.b.step3'), figure: <FigureAddButton /> },
    { text: t('install.b.step4'), figure: <FigureHomeIcon /> },
  ]
  return (
    <main data-testid="install-screen" data-screen="B" className="flex min-h-screen flex-col gap-4 p-5 pt-6 pb-32">
      <div className="flex flex-col items-center gap-3 text-center">
        <AppIcon />
        <BigTitle size="lg" className="mt-2">{t('install.b.title')}</BigTitle>
        <p className="text-ink-2">{t('install.b.desc')}</p>
      </div>
      {oldIos && <Note>{t('install.oldIos')}</Note>}

      <ol className="flex flex-col gap-4">
        {steps.map((s, i) => (
          <StepRow key={i} n={i + 1} figure={s.figure}>
            {s.text}
          </StepRow>
        ))}
      </ol>

      <Accordion summary={t('install.b.help')}>
        <p className="flex gap-1.5"><span aria-hidden="true">·</span><span>{t('install.b.helpScroll')}</span></p>
        <p className="flex gap-1.5"><span aria-hidden="true">·</span><span>{t('install.b.helpMenu')}</span></p>
      </Accordion>

      <button type="button" onClick={onSkip} className="min-h-11 self-center px-4 text-sm font-semibold text-ink-3">
        {t('install.b.skip')}
      </button>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 flex flex-col items-center pb-2" aria-hidden="true">
        <span className="text-sm font-bold text-green">{t('install.b.pointer')}</span>
        <span className="motion-safe:animate-bounce">
          <ArrowDown />
        </span>
      </div>
    </main>
  )
}
