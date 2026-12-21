import { describe, expect, it } from 'vitest'
import cases from './scenarios/shipping-cases.json'
import { normalizeShipping, validateShipping, type ShippingInput } from './shipping'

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
