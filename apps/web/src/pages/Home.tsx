import { OfflineBanner } from '../components/OfflineBanner'
import { t } from '../i18n'

export function Home() {
  return (
    <>
      <OfflineBanner />
      <main className="min-h-screen p-4">
        <h1 className="text-2xl font-bold">{t('app.name')}</h1>
        <p>{t('home.preparing')}</p>
      </main>
    </>
  )
}
