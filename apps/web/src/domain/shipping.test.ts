import { describe, expect, it } from 'vitest'
import cases from './scenarios/shipping-cases.json'
import { normalizeShipping, shippingCopyText, validateShipping, type ShippingInput } from './shipping'

type Case = { id: string; input: ShippingInput; ok: boolean; field?: string }
const all = (cases as { cases: Case[] }).cases

describe('배송 정보 검증 (DB check와 같은 표)', () => {
  it.each(all)('$id', ({ input, ok, field }) => {
    const r = validateShipping(normalizeShipping(input))
    expect(r.ok).toBe(ok)
    if (!r.ok) expect(r.field).toBe(field)
  })

  it('앞뒤 공백을 지우고 빈 상세 주소는 빈 문자열', () => {
    expect(
      normalizeShipping({ recipientName: ' 보리 ', phone: ' 010 ', address: ' 서울 ', addressDetail: '  ' }),
    ).toEqual({ recipientName: '보리', phone: '010', address: '서울', addressDetail: '' })
  })
})

describe('shippingCopyText', () => {
  const base = { recipientName: '모모', phone: '010-1111-2222', address: '서울 마포구 가상로 1' }
  it('상세 주소가 있으면 주소 뒤에 붙인다', () => {
    expect(shippingCopyText({ ...base, addressDetail: '2층' })).toBe('모모\n010-1111-2222\n서울 마포구 가상로 1 2층')
  })
  it('상세 주소가 없으면 주소만', () => {
    expect(shippingCopyText({ ...base, addressDetail: null })).toBe('모모\n010-1111-2222\n서울 마포구 가상로 1')
  })
})
