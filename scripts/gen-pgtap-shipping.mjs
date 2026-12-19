#!/usr/bin/env node
// 배송 정보 경계값 표(apps/web/src/domain/scenarios/shipping-cases.json) → pgTAP 파일 생성기.
// TS validateShipping과 DB save_shipping을 같은 표로 검사한다. 출력은 결정적(같은 입력 → 같은 바이트).
//   supabase/tests/scenarios/shipping.test.sql
//
// 사용법: node scripts/gen-pgtap-shipping.mjs [--input <json>] [--out <dir>]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_INPUT = join(ROOT, 'apps/web/src/domain/scenarios/shipping-cases.json')
const DEFAULT_OUT = join(ROOT, 'supabase/tests/scenarios')

/** 가상 유저 보리 (고정 uuid). */
const BORI = '00000000-0000-0000-0000-00000000b001'

const lit = (v) => `'${String(v).replaceAll("'", "''")}'`

function generate(file) {
  const cases = file.cases
  const lines = cases.map((c) => {
    const { recipientName: n, phone: p, address: a, addressDetail: d } = c.input
    const call = `select public.save_shipping(${lit(n)}, ${lit(p)}, ${lit(a)}, ${lit(d)})`
    if (call.includes('$$')) throw new Error(`$$ 포함 케이스: ${c.id}`)
    return c.ok
      ? `select lives_ok($$${call}$$, ${lit(`${c.id}: 저장됨`)});`
      : `select throws_ok($$${call}$$, 'P0001', 'error.badShipping', ${lit(`${c.id}: ${c.field} 거부`)});`
  })
  return `-- 생성 파일: 직접 고치지 마세요.
-- 원본: apps/web/src/domain/scenarios/shipping-cases.json
-- 다시 만들기: npm run gen:pgtap
begin;

select plan(${cases.length});

-- 가상 유저 보리 (가입 트리거가 pending 멤버를 만든다. pending도 저장할 수 있다)
insert into auth.users (id, email, raw_user_meta_data) values
  (${lit(BORI)}, 'shipping-b001@example.com', '{"full_name":"보리"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"${BORI}","role":"authenticated"}';

${lines.join('\n')}

select * from finish();
rollback;
`
}

function main() {
  const args = process.argv.slice(2)
  let input = DEFAULT_INPUT
  let out = DEFAULT_OUT
  for (let i = 0; i < args.length; i += 2) {
    if (args[i] === '--input') input = resolve(args[i + 1])
    else if (args[i] === '--out') out = resolve(args[i + 1])
    else throw new Error(`모르는 인자: ${args[i]}`)
  }
  const file = JSON.parse(readFileSync(input, 'utf8'))
  mkdirSync(out, { recursive: true })
  const target = join(out, 'shipping.test.sql')
  writeFileSync(target, generate(file))
  console.log(`썼어요: ${target}`)
}

try {
  main()
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
}
