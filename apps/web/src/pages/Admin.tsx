import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button, Note, Section } from '../components/ui'
import { currentLocale, t } from '../i18n'
import { RpcError, approveMember, type MemberOverview } from '../lib/members'
import { qk, useMemberOverview } from '../lib/queries'
import { inviteMessage } from './invite'

const mark = (on: boolean) => (on ? '✅' : '—')

function joinedDate(iso: string): string {
  return new Date(iso).toLocaleDateString(currentLocale(), { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' })
}

type RowProps = {
  m: MemberOverview
  busy: boolean
  onApprove: (id: string) => void
  muted?: boolean
}

function PendingRow({ m, busy, onApprove, muted = false }: RowProps) {
  return (
    <li className={`flex flex-col gap-1 ${muted ? 'text-ink-3' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-bold">{m.displayName}</p>
          <p className="text-sm">{t('admin.joined', { date: joinedDate(m.createdAt) })}</p>
        </div>
        <Button onClick={() => onApprove(m.id)} disabled={busy}>
          {t('admin.approve')}
        </Button>
      </div>
      {muted && <p className="text-sm">{t('admin.notOnboarded')}</p>}
    </li>
  )
}

/** 관리 도구 (승인·준비 상태·초대 메시지). 나 화면 안과 /admin 둘 다에서 쓴다. */
export function AdminPanel() {
  const qc = useQueryClient()
  const overview = useMemberOverview(true)
  const [approving, setApproving] = useState<ReadonlySet<string>>(new Set())
  const [failure, setFailure] = useState<string | null>(null)
  const [copyNote, setCopyNote] = useState<string | null>(null)

  async function onApprove(id: string) {
    if (approving.has(id)) return
    setApproving((s) => new Set(s).add(id))
    setFailure(null)
    try {
      await approveMember(id)
      await qc.invalidateQueries({ queryKey: qk.overview })
    } catch (e) {
      setFailure(t(e instanceof RpcError ? e.key : 'error.unknown'))
    } finally {
      setApproving((s) => {
        const next = new Set(s)
        next.delete(id)
        return next
      })
    }
  }

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(inviteMessage(window.location.origin, currentLocale()))
      setCopyNote(t('admin.copied'))
    } catch {
      setCopyNote(t('error.unknown'))
    }
  }

  const members = overview.data ?? []
  const ready = members.filter((m) => m.status === 'pending' && m.onboardedAt !== null)
  const joining = members.filter((m) => m.status === 'pending' && m.onboardedAt === null)
  const installed = members.filter((m) => m.status !== 'removed')

  return (
    <>
      {overview.isPending && <Note>{t('common.loading')}</Note>}
      {overview.isError && (
        <>
          <Note>{t('error.unknown')}</Note>
          <Button onClick={() => void overview.refetch()}>{t('common.retry')}</Button>
        </>
      )}
      {overview.isSuccess && (
        <>
          <Section title={t('admin.pending')}>
            <div data-testid="pending-ready">
              {ready.length === 0 ? (
                <Note>{t('admin.pendingNone')}</Note>
              ) : (
                <ul className="flex flex-col gap-3">
                  {ready.map((m) => (
                    <PendingRow key={m.id} m={m} busy={approving.has(m.id)} onApprove={(id) => void onApprove(id)} />
                  ))}
                </ul>
              )}
            </div>
            {joining.length > 0 && (
              <div data-testid="pending-joining" className="flex flex-col gap-2">
                <h3 className="text-sm font-bold text-ink-3">{t('admin.joining')}</h3>
                <ul className="flex flex-col gap-3">
                  {joining.map((m) => (
                    <PendingRow key={m.id} m={m} muted busy={approving.has(m.id)} onApprove={(id) => void onApprove(id)} />
                  ))}
                </ul>
              </div>
            )}
            {failure && <Note>{failure}</Note>}
          </Section>

          <Section title={t('admin.install')}>
            <ul className="flex flex-col gap-3">
              {installed.map((m) => (
                <li key={m.id} data-testid={`install-${m.id}`} className="flex flex-col gap-1">
                  <p className="font-bold">{m.displayName}</p>
                  <p className="flex flex-wrap gap-x-4 text-sm">
                    <span>{t('admin.install.home')} {mark(m.installedAt !== null)}</span>
                    <span>{t('admin.install.push')} {mark(m.hasPush)}</span>
                    <span>{t('admin.install.tested')} {mark(m.pushTestedAt !== null)}</span>
                  </p>
                </li>
              ))}
            </ul>
          </Section>
        </>
      )}

      <Section title={t('admin.invite')}>
        <p className="text-sm text-ink-2">{t('admin.inviteHint')}</p>
        <Button onClick={() => void onCopy()}>{t('admin.copyInvite')}</Button>
        {copyNote && <Note>{copyNote}</Note>}
      </Section>
    </>
  )
}

export function Admin() {
  return (
    <main data-testid="admin-page" className="flex min-h-screen flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold">{t('admin.title')}</h1>
      <AdminPanel />
      <Link to="/me" className="inline-flex min-h-11 items-center justify-center text-ink-2">
        {t('admin.back')}
      </Link>
    </main>
  )
}
