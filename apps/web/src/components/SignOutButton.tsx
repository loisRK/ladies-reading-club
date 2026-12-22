import { useQueryClient } from '@tanstack/react-query'
import { t } from '../i18n'
import { signOut } from '../lib/auth'

/** 로그아웃하고 저장해 둔 내 정보(이름·배송 정보 등)를 모두 비운다. 같은 폰에서 다른 계정으로 들어와도 앞사람 정보가 보이지 않게. */
export function SignOutButton() {
  const qc = useQueryClient()
  async function onClick() {
    try {
      await signOut()
    } finally {
      qc.clear()
    }
  }
  return (
    <button type="button" onClick={() => void onClick()} className="mx-auto flex min-h-11 items-center px-4 text-sm font-semibold text-ink-3">
      {t('entry.signOut')}
    </button>
  )
}
