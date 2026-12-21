import { Link } from 'react-router'
import { OfflineBanner } from '../components/OfflineBanner'
import { t } from '../i18n'
import { useMe } from '../lib/queries'

/** 자리표시 홈 — 이후 단계에서 "내가 할 일"로 바뀐다. */
export function Home() {
  const me = useMe()
  return (
    <>
      <OfflineBanner />
      <main className="min-h-screen p-4">
        <h1 className="text-2xl font-bold">{t('app.name')}</h1>
        <p>{t('home.preparing')}</p>
        <div className="mt-4 flex flex-col items-start gap-3">
          <Link to="/me" className="inline-flex min-h-11 items-center rounded-pill bg-primary px-4 text-on-primary">
            {t('home.openMe')}
          </Link>
          {/* 0단계 전용: 홈 화면 앱엔 주소창이 없어서 /check 로 갈 길이 필요함. 관리자에게만 */}
          {me.data?.role === 'admin' && (
            <a href="/check" className="inline-flex min-h-11 items-center rounded-pill bg-indigo px-4 text-ink">
              {t('home.openCheck')}
            </a>
          )}
        </div>
      </main>
    </>
  )
}
