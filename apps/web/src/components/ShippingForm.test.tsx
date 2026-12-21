import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '../i18n'

const h = vi.hoisted(() => ({ saveShipping: vi.fn() }))
vi.mock('../lib/members', async (orig) => ({ ...(await orig<typeof import('../lib/members')>()), saveShipping: h.saveShipping }))

const { ShippingForm } = await import('./ShippingForm')
const { RpcError } = await import('../lib/members')

function setup(props: Partial<React.ComponentProps<typeof ShippingForm>> = {}) {
  const onSaved = vi.fn()
  const qc = new QueryClient()
  render(
    <QueryClientProvider client={qc}>
      <ShippingForm initial={null} onSaved={onSaved} {...props} />
    </QueryClientProvider>,
  )
  return { onSaved }
}
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

beforeEach(() => {
  h.saveShipping.mockReset().mockResolvedValue(undefined)
})

describe('ShippingForm', () => {
  it('전화 칸은 숫자 키패드(tel), 주소 안내를 보여 준다', () => {
    setup()
    expect(screen.getByLabelText(t('shipping.phone'))).toHaveAttribute('inputmode', 'tel')
    expect(screen.getByLabelText(t('shipping.address'))).toHaveAttribute('placeholder', t('shipping.addressPlaceholder'))
    expect(screen.getByText(t('shipping.addressHint'))).toBeInTheDocument()
  })

  it('phone-letter: 전화 칸에 글자가 있으면 그 칸에 안내하고 저장하지 않는다', () => {
    setup()
    type(t('shipping.recipient'), '보리')
    type(t('shipping.phone'), '010-abcd-5678')
    type(t('shipping.address'), '서울 마포구 ○○로 12')
    fireEvent.click(screen.getByRole('button', { name: t('shipping.save') }))
    expect(screen.getByText(t('shipping.error.phone'))).toBeInTheDocument()
    expect(screen.getByLabelText(t('shipping.phone'))).toHaveAttribute('aria-invalid', 'true')
    expect(h.saveShipping).not.toHaveBeenCalled()
  })

  it('빈 칸은 받는 사람부터 안내한다', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: t('shipping.save') }))
    expect(screen.getByText(t('shipping.error.recipientName'))).toBeInTheDocument()
  })

  it('정상 값은 앞뒤 공백을 지워 저장하고 onSaved 를 부른다', async () => {
    const { onSaved } = setup()
    type(t('shipping.recipient'), '  보리 ')
    type(t('shipping.phone'), ' 010-1234-5678 ')
    type(t('shipping.address'), ' 서울 마포구 ○○로 12 ')
    type(t('shipping.addressDetail'), ' 101호 ')
    fireEvent.click(screen.getByRole('button', { name: t('shipping.save') }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(h.saveShipping).toHaveBeenCalledWith({
      recipientName: '보리',
      phone: '010-1234-5678',
      address: '서울 마포구 ○○로 12',
      addressDetail: '101호',
    })
  })

  it('저장된 값이 있으면 채워서 보여 준다', () => {
    setup({ initial: { recipientName: '모모', phone: '01011112222', address: '부산 ○○로 1', addressDetail: null } })
    expect(screen.getByLabelText(t('shipping.recipient'))).toHaveValue('모모')
    expect(screen.getByLabelText(t('shipping.addressDetail'))).toHaveValue('')
  })

  it('onSkip 이 있으면 건너뛰기 버튼을 보여 주고, 라벨을 바꿀 수 있다', () => {
    const onSkip = vi.fn()
    setup({ onSkip, skipLabelKey: 'common.close' })
    fireEvent.click(screen.getByRole('button', { name: t('common.close') }))
    expect(onSkip).toHaveBeenCalled()
  })

  it('저장이 실패하면 안내를 보여 주고 onSaved 를 부르지 않는다', async () => {
    h.saveShipping.mockRejectedValue(new RpcError('error.badShipping'))
    const { onSaved } = setup()
    type(t('shipping.recipient'), '보리')
    type(t('shipping.phone'), '01012345678')
    type(t('shipping.address'), '서울')
    fireEvent.click(screen.getByRole('button', { name: t('shipping.save') }))
    expect(await screen.findByText(t('error.badShipping'))).toBeInTheDocument()
    expect(onSaved).not.toHaveBeenCalled()
  })
})
