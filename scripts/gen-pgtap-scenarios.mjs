#!/usr/bin/env node
// 시나리오 표(apps/web/src/domain/scenarios/book-transitions.json) → pgTAP 파일 생성기.
// TS nextState와 DB RPC를 같은 표로 검사하기 위해 쓴다. 행동마다 파일 하나:
//   supabase/tests/scenarios/<action>.test.sql
//
// 사용법:
//   node scripts/gen-pgtap-scenarios.mjs [--actions register,request,…] [--input <json>] [--out <dir>]
// --actions를 주면 그 행동의 파일만 다시 쓴다. 출력은 결정적(같은 입력 → 같은 바이트).
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_INPUT = join(ROOT, 'apps/web/src/domain/scenarios/book-transitions.json')
const DEFAULT_OUT = join(ROOT, 'supabase/tests/scenarios')

const ACTIONS = ['register', 'request', 'cancel', 'finish', 'reclaim', 'send', 'receive', 'separate', 'updateFinished', 'archive', 'setHolder']

/** 가상 닉네임 → 고정 uuid (보리=b001 … 밤톨=b005). */
const MEMBER_IDS = new Map(
  ['보리', '모모', '두부', '콩이', '밤톨'].map((name, i) => [name, `00000000-0000-0000-0000-00000000b00${i + 1}`]),
)
/** 시나리오가 직접 넣는 책 id는 이 값부터. 등록 RPC가 만드는 책(identity)은 이보다 작다. */
const BOOK_ID_BASE = 100000
/** 대기열 requested_at 기준시각 (순번 초만큼 더한다). */
const QUEUE_BASE = '2026-11-01 09:00:00+09'

// ---------- SQL 조각 ----------

const lit = (v) => (v === null || v === undefined ? 'null' : `'${String(v).replaceAll("'", "''")}'`)
const textArray = (xs) => (xs.length === 0 ? `'{}'::text[]` : `array[${xs.map(lit).join(', ')}]::text[]`)

function memberId(name) {
  const id = MEMBER_IDS.get(name)
  if (!id) throw new Error(`모르는 멤버: ${name}`)
  return id
}

/** 시나리오 안의 ISBN 기호("A")를 시나리오끼리 겹치지 않는 13자리 숫자로 (register_book이 ISBN 형식을 검사함). 같은 입력 → 같은 값. */
const isbnOf = (scenarioId, symbol) =>
  symbol === null
    ? null
    : `978${(BigInt(`0x${createHash('sha1').update(`${scenarioId}:${symbol}`).digest('hex').slice(0, 12)}`) % 10_000_000_000n).toString().padStart(10, '0')}`

/** 완독자 기대값: 멤버 순서(uuid 순)로 정렬한 "이름:방식". */
const readersArray = (readers) =>
  Object.entries(readers)
    .sort(([a], [b]) => memberId(a).localeCompare(memberId(b)))
    .map(([name, via]) => `${name}:${via}`)

const HEADER = `-- 생성 파일: 직접 고치지 마세요.
-- 원본: apps/web/src/domain/scenarios/book-transitions.json
-- 다시 만들기: npm run gen:pgtap -- --actions <행동>
begin;
-- 시드(supabase/seed.sql)의 시험용 책이 있어도 빈 책 표에서 시작한다 (롤백되는 트랜잭션 안)
truncate public.books restart identity cascade;
`

// 검사용 임시 함수: 결과를 닉네임으로 보여 줘서 실패 메시지를 읽기 쉽게 한다.
const HELPERS = `
-- 검사용 임시 함수 (postgres 권한으로 읽음)
create function pg_temp.nick(p uuid) returns text language sql stable as
  $f$ select display_name from public.members where id = p $f$;
create function pg_temp.status(b bigint) returns text language sql stable as
  $f$ select status::text from public.books where id = b $f$;
create function pg_temp.owner(b bigint) returns text language sql stable as
  $f$ select pg_temp.nick(owner_id) from public.books where id = b $f$;
create function pg_temp.holder(b bigint) returns text language sql stable as
  $f$ select pg_temp.nick(holder_id) from public.books where id = b $f$;
create function pg_temp.pass_to(b bigint) returns text language sql stable as
  $f$ select pg_temp.nick(pass_to_id) from public.books where id = b $f$;
create function pg_temp.isbn(b bigint) returns text language sql stable as
  $f$ select isbn from public.books where id = b $f$;
create function pg_temp.queue(b bigint) returns text[] language sql stable as
  $f$ select coalesce(array_agg(pg_temp.nick(member_id) order by priority, requested_at), '{}')
      from public.requests where book_id = b $f$;
create function pg_temp.readers(b bigint) returns text[] language sql stable as
  $f$ select coalesce(array_agg(pg_temp.nick(member_id) || ':' || via order by member_id), '{}')
      from public.reads where book_id = b $f$;
create function pg_temp.events(b bigint) returns text[] language sql stable as
  $f$ select coalesce(array_agg(type order by id), '{}') from public.events where book_id = b $f$;
`

function membersSetup(members) {
  const all = [...members.active, ...members.pending]
  const rows = all.map(
    (name) => `  (${lit(memberId(name))}, ${lit(`scenario-${memberId(name).slice(-4)}@example.com`)}, ${lit(JSON.stringify({ full_name: name }))})`,
  )
  return `-- 멤버: 가입 트리거가 members(pending)를 만들고, active만 올린다
insert into auth.users (id, email, raw_user_meta_data) values
${rows.join(',\n')};
update public.members set status = 'active' where id in (${members.active.map((n) => lit(memberId(n))).join(', ')});
`
}

/** given의 책 하나(+대기열·완독자)를 postgres 권한으로 넣는 SQL. */
function insertBook(id, scenarioId, state) {
  const b = state.book
  const lines = [
    `insert into public.books (id, isbn, title, owner_id, holder_id, status, pass_to_id, created_by) overriding system value values`,
    `  (${id}, ${lit(isbnOf(scenarioId, b.isbn))}, '가상책', ${lit(memberId(b.owner))}, ${lit(memberId(b.holder))}, ${lit(b.status)}, ${b.passTo === null ? 'null' : lit(memberId(b.passTo))}, ${lit(memberId(b.owner))});`,
  ]
  if (state.queue.length > 0) {
    lines.push(
      `insert into public.requests (book_id, member_id, requested_at) values`,
      state.queue.map((m, i) => `  (${id}, ${lit(memberId(m))}, timestamptz '${QUEUE_BASE}' + interval '${i + 1} seconds')`).join(',\n') + ';',
    )
  }
  const readers = Object.entries(state.readers)
  if (readers.length > 0) {
    lines.push(
      `insert into public.reads (book_id, member_id, via) values`,
      readers.map(([m, via]) => `  (${id}, ${lit(memberId(m))}, ${lit(via)})`).join(',\n') + ';',
    )
  }
  return lines.join('\n')
}

/** RPC 호출 SQL. register는 새 책 id를 scn.book 설정에 담는다. */
function callSql(s, ids) {
  const action = s.action
  const date = (d) => (d === undefined ? '' : `, date ${lit(d)}`)
  switch (action.type) {
    case 'register':
      return `select set_config('scn.book', public.register_book(${lit(isbnOf(s.id, action.isbn))}, ${lit(action.title)}, null, null, null, ${lit(memberId(action.owner))}, ${lit(action.mode)}${action.holder === undefined ? '' : `, ${lit(memberId(action.holder))}::uuid, ${action.holderDone === true}`})::text, true)`
    case 'request':
      return `select public.request_book(${ids.self})`
    case 'cancel':
      return `select public.cancel_request(${ids.self})`
    case 'finish':
      return `select public.finish_reading(${ids.self}${date(action.finishedOn)})`
    case 'reclaim':
      return `select public.reclaim_book(${ids.self})`
    case 'send':
      // 받는 사람: 시나리오의 그 책 passTo (홈은 받는 사람별 묶음 하나를 보낸다)
      return `select public.mark_sent(array[${action.books.map((k) => bookId(ids, k)).join(', ')}]::bigint[], ${s.given.book?.passTo ? `${lit(memberId(s.given.book.passTo))}::uuid` : 'null'})`
    case 'receive':
      return `select public.mark_received(array[${action.books.map((k) => bookId(ids, k)).join(', ')}]::bigint[])`
    case 'separate':
      return `select public.mark_read_separately(${ids.self}${date(action.finishedOn)})`
    case 'updateFinished':
      return `select public.update_finished_at(${ids.self}${date(action.finishedOn)})`
    case 'archive':
      return `select public.archive_book(${ids.self})`
    case 'setHolder':
      return `select public.set_book_holder(${ids.self}, ${lit(memberId(action.holder))}::uuid, ${action.holderDone === true})`
    default:
      throw new Error(`모르는 행동: ${action.type}`)
  }
}

function bookId(ids, key) {
  const id = ids[key]
  if (id === undefined) throw new Error(`모르는 책 키: ${key}`)
  return id
}

/** 책 하나의 상태 검사들. expect에 있는 필드만 검사한다. */
function bookChecks(label, idExpr, scenarioId, exp) {
  const checks = []
  const b = exp.book ?? {}
  const field = (key, fn, value) => checks.push(`select is(pg_temp.${fn}(${idExpr}), ${lit(value)}, ${lit(`${label}: ${key}`)});`)
  if ('status' in b) field('status', 'status', b.status)
  if ('owner' in b) field('owner', 'owner', b.owner)
  if ('holder' in b) field('holder', 'holder', b.holder)
  if ('passTo' in b) field('passTo', 'pass_to', b.passTo)
  if ('isbn' in b) field('isbn', 'isbn', isbnOf(scenarioId, b.isbn))
  if (exp.queue) checks.push(`select is(pg_temp.queue(${idExpr}), ${textArray(exp.queue)}, ${lit(`${label}: queue`)});`)
  if (exp.readers) checks.push(`select is(pg_temp.readers(${idExpr}), ${textArray(readersArray(exp.readers))}, ${lit(`${label}: readers`)});`)
  if (exp.events) checks.push(`select is(pg_temp.events(${idExpr}), ${textArray(exp.events)}, ${lit(`${label}: events`)});`)
  return checks
}

/** 시나리오 하나 → { sql, count }. k는 파일 안 순번(책 id 계산용). */
function scenarioSql(s, k, state) {
  const self = BOOK_ID_BASE + 10 * k
  const ids = { self }
  const others = s.given.otherBooks ?? []
  others.forEach((o, i) => (ids[o.key] = self + 1 + i))

  const isRegister = s.action.type === 'register'
  const call = callSql(s, ids)

  const out = [`\n-- ${s.id}`]
  if (s.given.book !== null) out.push(insertBook(self, s.id, s.given))
  for (const o of others) out.push(insertBook(ids[o.key], s.id, o))
  out.push(
    `set local role authenticated;`,
    `set local request.jwt.claims = ${lit(JSON.stringify({ sub: memberId(s.actor), role: 'authenticated' }))};`,
  )

  // 첫 검사는 RPC 호출 자체(actor 권한), 나머지는 reset role 뒤 postgres 권한으로 상태를 읽는다
  const checks = []
  if ('error' in s.expect) {
    out.push(`select throws_ok($$${call}$$, 'P0001', ${lit(s.expect.error)}, ${lit(`${s.id}: ${s.expect.error}`)});`)
    if (isRegister) {
      // 실패한 등록은 책을 만들지 않는다 (지금까지 성공한 등록 수 그대로)
      checks.push(
        `select is((select count(*) from public.books where id < ${BOOK_ID_BASE}), ${state.registered}::bigint, ${lit(`${s.id}: 책이 생기지 않음`)});`,
      )
    }
    // 상태는 그대로: given과 같고 이벤트 없음
    const unchanged = (label, id, g) =>
      bookChecks(label, id, s.id, {
        book: { status: g.book.status, holder: g.book.holder, passTo: g.book.passTo },
        queue: g.queue,
        readers: g.readers,
        events: [],
      })
    if (s.given.book !== null) checks.push(...unchanged(`${s.id} 그대로`, self, s.given))
    for (const o of others) checks.push(...unchanged(`${s.id} 그대로 ${o.key}`, ids[o.key], o))
  } else {
    out.push(`select lives_ok($$${call}$$, ${lit(`${s.id}: 성공`)});`)
    if (isRegister) state.registered += 1
    const idExpr = isRegister ? `nullif(current_setting('scn.book', true), '')::bigint` : String(self)
    checks.push(...bookChecks(s.id, idExpr, s.id, s.expect))
    for (const o of s.expect.otherBooks ?? []) {
      checks.push(...bookChecks(`${s.id} ${o.key}`, bookId(ids, o.key), s.id, o))
    }
  }
  out.push('reset role;', ...checks)
  return { sql: out.join('\n'), count: checks.length + 1 }
}

/** 행동 하나의 파일 내용. */
function generateFile(file, action) {
  const scenarios = file.scenarios.filter((s) => s.action.type === action)
  if (scenarios.length === 0) throw new Error(`시나리오 없음: ${action}`)
  const state = { registered: 0 }
  const parts = scenarios.map((s, i) => scenarioSql(s, i + 1, state))
  const plan = parts.reduce((n, p) => n + p.count, 0)
  return [
    HEADER,
    `select plan(${plan});`,
    HELPERS,
    membersSetup(file.members),
    ...parts.map((p) => p.sql),
    '',
    'select * from finish();',
    'rollback;',
    '',
  ].join('\n')
}

function parseArgs(argv) {
  const opts = { input: DEFAULT_INPUT, out: DEFAULT_OUT, actions: null }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const value = argv[i + 1]
    if (arg === '--input') opts.input = resolve(value)
    else if (arg === '--out') opts.out = resolve(value)
    else if (arg === '--actions') opts.actions = value.split(',').map((a) => a.trim()).filter(Boolean)
    else throw new Error(`모르는 인자: ${arg}`)
    i += 1
  }
  return opts
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  const file = JSON.parse(readFileSync(opts.input, 'utf8'))
  const present = ACTIONS.filter((a) => file.scenarios.some((s) => s.action.type === a))
  const actions = opts.actions ?? present
  for (const a of actions) if (!ACTIONS.includes(a)) throw new Error(`모르는 행동: ${a}`)
  mkdirSync(opts.out, { recursive: true })
  for (const a of actions) {
    const target = join(opts.out, `${a}.test.sql`)
    writeFileSync(target, generateFile(file, a))
    console.log(`썼어요: ${target}`)
  }
}

try {
  main()
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
}
