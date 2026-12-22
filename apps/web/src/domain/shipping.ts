import type { Shipping } from '../lib/members'
// 배송 정보 입력 규칙. DB check(0010_member_shipping.sql)와 같은 표(shipping-cases.json)로 양쪽을 검사한다.
export type ShippingInput = {
  recipientName: string
  phone: string
  address: string
  addressDetail: string
}

export type ShippingField = 'recipientName' | 'phone' | 'address' | 'addressDetail'

export type ShippingCheck = { ok: true } | { ok: false; field: ShippingField }

// 앞뒤에서 지우는 공백: 스페이스, \t \n \r \v \f, NBSP(U+00A0), 전각 공백(U+3000).
// DB의 public._trim_ws(0010_member_shipping.sql)와 반드시 같은 집합이어야 한다. (JS .trim()·[[:space:]]는 쓰지 않음)
const EDGE_WS = /^[ \t\n\r\v\f\u00a0\u3000]+|[ \t\n\r\v\f\u00a0\u3000]+$/g
const trimWs = (s: string): string => s.replace(EDGE_WS, '')

export function normalizeShipping(i: ShippingInput): ShippingInput {
  return {
    recipientName: trimWs(i.recipientName),
    phone: trimWs(i.phone),
    address: trimWs(i.address),
    addressDetail: trimWs(i.addressDetail),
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

/** [주소 복사]로 클립보드에 넣을 글: 이름, 전화번호, 주소(+상세 주소). */
export function shippingCopyText(s: Shipping): string {
  const addr = s.addressDetail ? `${s.address} ${s.addressDetail}` : s.address
  return `${s.recipientName}\n${s.phone}\n${addr}`
}
