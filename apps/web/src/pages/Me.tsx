import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Avatar } from '../components/Avatar'
import { MyShelf } from '../components/MyShelf'
import { NameField } from '../components/NameField'
import { PushControls } from '../components/PushControls'
import { ShippingForm } from '../components/ShippingForm'
import { SignOutButton } from '../components/SignOutButton'
import { Button, Note, Section } from '../components/ui'
import { t } from '../i18n'
import { RpcError, clearShipping, type Shipping } from '../lib/members'
import { qk, useLibrary, useMe, useMyShipping } from '../lib/queries'
import { AdminPanel } from './Admin'
import { PageTitle } from '../components/PageTitle'

type Mode = 'view' | 'edit' | 'confirmClear'

function ShippingSection() {
  const qc = useQueryClient()
  const q = useMyShipping()
  const [mode, setMode] = useState<Mode>('view')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  async function onClear() {
    setBusy(true)
    setFailure(null)
    try {
      await clearShipping()
      await qc.invalidateQueries({ queryKey: qk.shipping })
      setMode('view')
    } catch (e) {
      setFailure(t(e instanceof RpcError ? e.key : 'error.unknown'))
    } finally {
      setBusy(false)
    }
  }

  let body
  if (q.isPending) {
    body = <Note>{t('common.loading')}</Note>
  } else if (q.isError) {
    // 못 불러왔을 때 빈 폼을 열면 저장하다가 기존 주소를 덮어쓴다 → 다시 해 보기만 보인다.
    body = (
      <>
        <Note>{t('error.unknown')}</Note>
        <Button onClick={() => void q.refetch()}>{t('common.retry')}</Button>
      </>
    )
  } else if (mode === 'edit') {
    body = (
      <ShippingForm
        initial={q.data}
        onSaved={() => setMode('view')}
        onSkip={() => setMode('view')}
        skipLabelKey="common.cancel"
      />
    )
  } else if (q.data === null) {
    body = (
      <>
        <Note>{t('me.shipping.none')}</Note>
        <Button onClick={() => setMode('edit')}>{t('me.shipping.add')}</Button>
      </>
    )
  } else {
    body = (
      <>
        <ShippingSummary value={q.data} />
        {mode === 'confirmClear' ? (
          <>
            <Note>{t('me.shipping.clearAsk')}</Note>
            <div className="flex gap-2">
              <Button onClick={() => void onClear()} disabled={busy}>
                {t('me.shipping.clearConfirm')}
              </Button>
              <Button className="bg-canvas text-ink" onClick={() => setMode('view')} disabled={busy}>
                {t('common.cancel')}
              </Button>
            </div>
          </>
        ) : (
          <div className="flex gap-2">
            <Button onClick={() => setMode('edit')}>{t('me.shipping.edit')}</Button>
            <Button className="bg-canvas text-ink" onClick={() => setMode('confirmClear')}>
              {t('me.shipping.clear')}
            </Button>
          </div>
        )}
      </>
    )
  }

  return (
    <Section title={t('shipping.title')}>
      {body}
      {failure && <Note>{failure}</Note>}
    </Section>
  )
}

/** 화면에만 그린다. 값은 어디에도 기록하지 않는다. */
function ShippingSummary({ value }: { value: Shipping }) {
  return (
    <div data-testid="shipping-summary" className="flex flex-col gap-1 text-sm">
      <p>{value.recipientName}</p>
      <p>{value.phone}</p>
      <p>
        {value.address}
        {value.addressDetail ? ` ${value.addressDetail}` : ''}
      </p>
    </div>
  )
}

/** 시안 v1.1 프로필 카드: 큰 얼굴, 이름, 역할, [이름 바꾸기] */
function ProfileCard({ id, name, admin }: { id: string; name: string; admin: boolean }) {
  const lib = useLibrary()
  const [editing, setEditing] = useState(false)
  return (
    <section data-testid="profile-card" className="flex flex-col items-center gap-1 rounded-lg bg-indigo px-5 py-7 text-center">
      <Avatar id={id} name={name} members={lib.data?.activeMembers ?? [{ id }]} size="lg" />
      <p className="mt-3 text-xl font-extrabold">{name}</p>
      <p className="text-sm text-ink-2">{t(admin ? 'me.role.admin' : 'me.role.member')}</p>
      {editing ? (
        <div className="mt-3 w-full text-left">
          <NameField initial={name} onSaved={() => setEditing(false)} />
          <button type="button" onClick={() => setEditing(false)} className="mt-1 flex min-h-11 w-full items-center justify-center text-sm text-ink-2">
            {t('common.cancel')}
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setEditing(true)} className="flex min-h-11 items-center px-3 text-sm font-semibold text-link">
          {t('me.rename')}
        </button>
      )}
    </section>
  )
}

export function Me() {
  const me = useMe()
  const admin = me.data?.role === 'admin'
  return (
    <main data-testid="me-page" className="flex flex-col gap-4 p-4">
      <PageTitle title={t('me.title')} />
      {me.data && <ProfileCard key={me.data.displayName} id={me.data.id} name={me.data.displayName} admin={admin} />}
      <MyShelf />
      <Section title={t('push.title')}>
        <PushControls />
      </Section>
      <ShippingSection />
      {admin && (
        <div data-testid="me-admin" className="flex flex-col gap-4">
          <h2 className="mt-2 flex items-center gap-2 text-lg font-bold">
            {t('me.admin')}
            <span className="rounded-lg bg-magenta px-2 py-0.5 text-[11px] font-semibold text-ink">{t('me.adminOnly')}</span>
          </h2>
          <AdminPanel />
          {/* 홈 화면 앱엔 주소창이 없어서 /check 로 갈 길이 필요함. 관리자에게만 */}
          <a href="/check" className="inline-flex min-h-11 items-center self-start rounded-pill bg-indigo px-4 text-sm text-ink">
            {t('home.openCheck')}
          </a>
        </div>
      )}
      <SignOutButton />
    </main>
  )
}
