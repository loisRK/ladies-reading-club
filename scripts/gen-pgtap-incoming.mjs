#!/usr/bin/env node
// 받을 책 수 사례 표(apps/web/src/domain/scenarios/incoming-cases.json) → pgTAP 파일 생성기.
// 웹 incomingCount와 DB incoming_count를 같은 표로 검사한다. 출력은 결정적(같은 입력 → 같은 바이트).
//   supabase/tests/scenarios/incoming.test.sql
//
// 사용법: node scripts/gen-pgtap-incoming.mjs [--input <json>] [--out <dir>]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_INPUT = join(ROOT, 'apps/web/src/domain/scenarios/incoming-cases.json')
const DEFAULT_OUT = join(ROOT, 'supabase/tests/scenarios')

/** 가상 멤버 5명 (고정 uuid). */
const MEMBERS = {
  bori: ['00000000-0000-0000-0000-00000000c001', '보리'],
  momo: ['00000000-0000-0000-0000-00000000c002', '모모'],
  dubu: ['00000000-0000-0000-0000-00000000c003', '두부'],
  kongi: ['00000000-0000-0000-0000-00000000c004', '콩이'],
  bamtol: ['00000000-0000-0000-0000-00000000c005', '밤톨'],
}
const lit = (v) => `'${String(v).replaceAll("'", "''")}'`
const uid = (nick) => {
  const m = MEMBERS[nick]
  if (!m) throw new Error(`모르는 멤버: ${nick}`)
  return lit(m[0])
}

function bookInsert(b, i) {
  // 돌려주는 중(RETURNING)은 받는 사람이 주인이어야 한다(returning_goes_to_owner). 나머지는 보유자가 주인.
  const owner = b.status === 'RETURNING' ? b.passTo : b.holder
  const passTo = b.passTo === null ? 'null' : uid(b.passTo)
  return `insert into public.books (title, owner_id, holder_id, status, pass_to_id, created_by) values
  (${lit(`가상책${i + 1}`)}, ${uid(owner)}, ${uid(b.holder)}, ${lit(b.status)}, ${passTo}, ${uid(owner)});`
}

function generate(file) {
  const cases = file.cases
  const blocks = cases.map((c) => {
    const inserts = c.books.map(bookInsert).join('\n')
    return `-- ${c.id}
${inserts}
select is(public.incoming_count(${uid(c.me)}), ${c.expected}, ${lit(c.id)});
delete from public.books;`
  })
  const members = Object.values(MEMBERS)
    .map(([id, name], i) => `  (${lit(id)}, ${lit(`incoming-c00${i + 1}@example.com`)}, ${lit(`{"full_name":"${name}"}`)})`)
    .join(',\n')
  return `-- 생성 파일: 직접 고치지 마세요.
-- 원본: apps/web/src/domain/scenarios/incoming-cases.json
-- 다시 만들기: npm run gen:pgtap
begin;

select plan(${cases.length});

-- 가상 멤버 5명 (가입 트리거가 pending 멤버를 만든다 → active로)
insert into auth.users (id, email, raw_user_meta_data) values
${members};
update public.members set status = 'active'
  where id in (${Object.values(MEMBERS).map(([id]) => lit(id)).join(', ')});

-- 읽는 중인데 받을 사람이 있는 책(표의 오탐 사례)은 평소엔 막혀 있으므로 이 시험 안에서만 검사를 푼다 (rollback으로 되돌아감)
alter table public.books drop constraint pass_to_matches_status;

${blocks.join('\n\n')}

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
  const target = join(out, 'incoming.test.sql')
  writeFileSync(target, generate(file))
  console.log(`썼어요: ${target}`)
}

try {
  main()
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
}
