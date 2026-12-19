import { t } from '../i18n'

/** 홈 화면에 추가하지 않고 쓰는 동안 화면 맨 위에 계속 보이는 한 줄 안내. */
export function InstallBanner() {
  return (
    <div role="status" className="bg-indigo-2 px-4 py-3 text-center text-sm text-ink">
      {t('install.banner')}
    </div>
  )
}
