import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { shippingCopyText } from '../domain/shipping'
import { t } from '../i18n'
import type { Shipping } from '../lib/members'
import { ShippingBlock } from './ShippingBlock'

const ship: Shipping = {
  recipientName: '모모', phone: '010-0000-0000', address: '서울시 가상구 예시로 1', addressDetail: '101호',
}

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true })
}
afterEach(() => setClipboard(undefined))

describe('ShippingBlock', () => {
  it('shows-fields: 이름·전화번호·주소·상세 주소와 [주소 복사]', () => {
    render(<ShippingBlock name="모모" shipping={ship} />)
    expect(screen.getByText(ship.recipientName)).toBeInTheDocument()
    expect(screen.getByText(ship.phone)).toBeInTheDocument()
    expect(screen.getByText(ship.address)).toBeInTheDocument()
    expect(screen.getByText(ship.addressDetail as string)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('home.copyAddress') })).toBeInTheDocument()
  })

  it('상세 주소가 없으면 그 줄이 없다', () => {
    render(<ShippingBlock name="모모" shipping={{ ...ship, addressDetail: null }} />)
    expect(screen.queryByText(t('shipping.addressDetail'))).toBeNull()
  })

  it('copy-ok: 복사하면 writeText 한 번, 복사했어요', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    setClipboard({ writeText })
    render(<ShippingBlock name="모모" shipping={ship} />)
    fireEvent.click(screen.getByRole('button', { name: t('home.copyAddress') }))
    await waitFor(() => expect(screen.getByText(t('home.copied'))).toBeInTheDocument())
    expect(screen.getByRole('status')).toHaveTextContent(t('home.copied'))
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith(shippingCopyText(ship))
  })

  it('copy-fails: clipboard 가 없으면 실패 문구', async () => {
    setClipboard(undefined)
    render(<ShippingBlock name="모모" shipping={ship} />)
    fireEvent.click(screen.getByRole('button', { name: t('home.copyAddress') }))
    await waitFor(() => expect(screen.getByText(t('home.copyFailed'))).toBeInTheDocument())
    expect(screen.getByRole('status')).toHaveTextContent(t('home.copyFailed'))
  })

  it('copy-fails: writeText 가 reject 되어도 실패 문구', async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) })
    render(<ShippingBlock name="모모" shipping={ship} />)
    fireEvent.click(screen.getByRole('button', { name: t('home.copyAddress') }))
    await waitFor(() => expect(screen.getByText(t('home.copyFailed'))).toBeInTheDocument())
  })

  it('no-address: 주소가 없으면 안내만, 복사 버튼 없음', () => {
    render(<ShippingBlock name="밤톨" shipping={null} />)
    expect(screen.getByText(t('home.noAddress', { name: '밤톨', nameSubj: '밤톨이' }))).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
