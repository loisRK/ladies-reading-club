import { OfflineBanner } from '../components/OfflineBanner'
import { t } from '../i18n'

export function Home() {
  return (
    <>
      <OfflineBanner />
      <main className="min-h-screen p-4">
        <h1 className="text-2xl font-bold">{t('app.name')}</h1>
        <p>{t('home.preparing')}</p>
        {/* 0단계 전용: 홈 화면 앱엔 주소창이 없어서 /check 로 갈 길이 필요함 */}
        <a
          href="/check"
          className="mt-4 inline-flex min-h-11 items-center rounded-pill bg-primary px-4 text-on-primary"
        >
          {t('home.openCheck')}
        </a>
      </main>
    </>
  )
}
