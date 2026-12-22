#!/usr/bin/env node
// 책 정보 경계값 표(apps/web/src/domain/scenarios/book-info-cases.json) → pgTAP 파일 생성기.
// TS validateBookInfo와 DB update_book_info를 같은 표로 검사한다. 출력은 결정적(같은 입력 → 같은 바이트).
//   supabase/tests/scenarios/bookInfo.test.sql
//
// 사용법: node scripts/gen-pgtap-book-info.mjs [--input <json>] [--out <dir>]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_INPUT = join(ROOT, 'apps/web/src/domain/scenarios/book-info-cases.json')
const DEFAULT_OUT = join(ROOT, 'supabase/tests/scenarios')

/** 가상 유저 보리 (고정 uuid, active 주인). */
const BORI = '00000000-0000-0000-0000-00000000b002'

const lit = (v) => (v === null || v === undefined ? 'null' : `'${String(v).replaceAll("'", "''")}'`)

function generate(file) {
  const cases = file.cases
  const lines = cases.map((c) => {
    const { title: t, author: a, publisher: p, coverUrl: u } = c.input
    const call = `select public.update_book_info((select id from public.books limit 1), ${lit(t)}, ${lit(a)}, ${lit(p)}, ${lit(u)})`
    if (call.includes('$$')) throw new Error(`$$ 포함 케이스: ${c.id}`)
    return c.ok
      ? `select lives_ok($$${call}$$, ${lit(`${c.id}: 저장됨`)});`
      : `select throws_ok($$${call}$$, 'P0001', 'error.badBookInfo', ${lit(`${c.id}: ${c.field} 거부`)});`
  })
  return `-- 생성 파일: 직접 고치지 마세요.
-- 원본: apps/web/src/domain/scenarios/book-info-cases.json
-- 다시 만들기: npm run gen:pgtap
begin;
-- 시드(supabase/seed.sql)의 시험용 책이 있어도 빈 책 표에서 시작한다 (롤백되는 트랜잭션 안)
truncate public.books restart identity cascade;

select plan(${cases.length});

-- 가상 유저 보리 (가입 트리거가 pending 멤버를 만들므로 active로 올린다)
insert into auth.users (id, email, raw_user_meta_data) values
  (${lit(BORI)}, 'book-info-b002@example.com', '{"full_name":"보리"}');
update public.members set status = 'active' where id = ${lit(BORI)};

set local role authenticated;
set local request.jwt.claims = '{"sub":"${BORI}","role":"authenticated"}';

-- 책 1권 (보리가 주인)
select public.register_book('9788982819278', '고래', '천명관', '문학동네', null, ${lit(BORI)}, 'ALREADY_READ');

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
  const target = join(out, 'bookInfo.test.sql')
  writeFileSync(target, generate(file))
  console.log(`썼어요: ${target}`)
}

try {
  main()
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
}
