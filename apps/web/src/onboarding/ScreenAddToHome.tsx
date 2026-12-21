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
    <main data-testid="install-screen" data-screen="B" className="flex min-h-screen flex-col gap-4 p-4 pb-32">
      <img src="/icon-180.png" alt={t('install.fig.iconAlt')} className="size-20 self-center rounded-lg" />
      <h1 className="text-center text-2xl font-bold">{t('install.b.title')}</h1>
      <p className="text-center text-ink-2">{t('install.b.desc')}</p>
      {oldIos && <Note>{t('install.oldIos')}</Note>}

      <ol className="flex flex-col gap-4">
        {steps.map((s, i) => (
          <li key={i} className="flex flex-col gap-2 rounded-lg bg-indigo p-4">
            <p className="flex gap-2 font-bold">
              <span aria-hidden="true">{i + 1}.</span>
              <span>{s.text}</span>
            </p>
            {s.figure}
          </li>
        ))}
      </ol>

      <details className="text-sm text-ink-2">
        <summary className="flex min-h-11 cursor-pointer items-center">{t('install.b.help')}</summary>
        <p className="pb-2">{t('install.b.helpScroll')}</p>
        <p className="pb-3">{t('install.b.helpMenu')}</p>
      </details>

      <button type="button" onClick={onSkip} className="min-h-11 self-center px-4 text-sm text-ink-3 underline">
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
