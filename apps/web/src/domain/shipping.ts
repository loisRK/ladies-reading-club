// 배송 정보 입력 규칙. DB check(0010_member_shipping.sql)와 같은 표(shipping-cases.json)로 양쪽을 검사한다.
export type ShippingInput = {
  recipientName: string
  phone: string
  address: string
  addressDetail: string
}

export type ShippingField = 'recipientName' | 'phone' | 'address' | 'addressDetail'

export type ShippingCheck = { ok: true } | { ok: false; field: ShippingField }

export function normalizeShipping(i: ShippingInput): ShippingInput {
  return {
    recipientName: i.recipientName.trim(),
    phone: i.phone.trim(),
    address: i.address.trim(),
    addressDetail: i.addressDetail.trim(),
  }
}

const len = (s: string): number => [...s].length
const PHONE_CHARS = /^[0-9+()\- ]+$/

/** 이미 normalizeShipping을 거친 값을 검사한다. */
export function validateShipping(i: ShippingInput): ShippingCheck {
  if (len(i.recipientName) < 1 || len(i.recipientName) > 30) return { ok: false, field: 'recipientName' }
  const digits = i.phone.replace(/[^0-9]/g, '').length
  if (!PHONE_CHARS.test(i.phone) || digits < 7 || digits > 15) return { ok: false, field: 'phone' }
  if (len(i.address) < 1 || len(i.address) > 200) return { ok: false, field: 'address' }
  if (len(i.addressDetail) > 100) return { ok: false, field: 'addressDetail' }
  return { ok: true }
}
