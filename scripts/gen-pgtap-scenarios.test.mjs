// 시나리오 → pgTAP 생성기 테스트 (node:test). 실행: npm run test:scripts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('./gen-pgtap-scenarios.mjs', import.meta.url))

const SMALL = {
  members: { active: ['보리', '모모', '두부', '콩이'], pending: ['밤톨'] },
  scenarios: [
    {
      id: 'T7',
      given: {
        book: { status: 'HOLDING', owner: '보리', holder: '모모', passTo: null, isbn: 'A' },
        queue: [],
        readers: { 보리: 'CIRCULATION', 모모: 'CIRCULATION' },
      },
      actor: '두부',
      action: { type: 'request' },
      expect: {
        book: { status: 'READY_TO_PASS', holder: '모모', passTo: '두부' },
        queue: ['두부'],
        readers: { 보리: 'CIRCULATION', 모모: 'CIRCULATION' },
        events: ['REQUEST'],
      },
    },
    {
      id: 'deny-finish-notHolder',
      given: {
        book: { status: 'READING', owner: '보리', holder: '모모', passTo: null, isbn: 'A' },
        queue: ['두부'],
        readers: {},
      },
      actor: '두부',
      action: { type: 'finish', finishedOn: '2026-11-10' },
      expect: { error: 'error.notHolder' },
    },
  ],
}

/** 작은 JSON을 임시 폴더에 쓰고 생성기를 돌린다. 출력 폴더를 돌려준다. */
function run(args, out = mkdtempSync(join(tmpdir(), 'pgtap-out-'))) {
  const dir = mkdtempSync(join(tmpdir(), 'pgtap-in-'))
  const input = join(dir, 'scenarios.json')
  writeFileSync(input, JSON.stringify(SMALL))
  execFileSync(process.execPath, [SCRIPT, '--input', input, '--out', out, ...args], { stdio: 'pipe' })
  return out
}

test('행동마다 파일 하나, plan 개수와 시나리오 id 주석이 들어간다', () => {
  const out = run([])
  assert.deepEqual(readdirSync(out).sort(), ['finish.test.sql', 'request.test.sql'])
  for (const [file, id] of [
    ['request.test.sql', 'T7'],
    ['finish.test.sql', 'deny-finish-notHolder'],
  ]) {
    const sql = readFileSync(join(out, file), 'utf8')
    assert.equal(sql.match(/select plan\(\d+\);/g)?.length, 1, `${file}: plan 한 번`)
    assert.match(sql, new RegExp(`^-- ${id}$`, 'm'), `${file}: id 주석`)
    assert.match(sql, /^begin;$/m)
    assert.match(sql, /^select \* from finish\(\);$/m)
    assert.match(sql, /^rollback;$/m)
    // plan(n)의 n이 실제 검사 수와 같아야 한다
    const planned = Number(sql.match(/select plan\((\d+)\);/)[1])
    const asserted = sql.match(/^select (is|lives_ok|throws_ok)\(/gm).length
    assert.equal(planned, asserted, `${file}: plan 수 = 검사 수`)
  }
  const deny = readFileSync(join(out, 'finish.test.sql'), 'utf8')
  assert.match(deny, /throws_ok\(.*'P0001', 'error\.notHolder'/)
})

test('두 번 돌려도 바이트가 같다', () => {
  const a = run([])
  const b = run([])
  for (const file of readdirSync(a)) {
    assert.ok(readFileSync(join(a, file)).equals(readFileSync(join(b, file))), file)
  }
})

test('--actions request면 request 파일만 쓴다', () => {
  const out = run(['--actions', 'request'])
  assert.deepEqual(readdirSync(out), ['request.test.sql'])
})

test('모르는 행동 이름은 거부한다', () => {
  assert.throws(
    () => run(['--actions', 'reqest']),
    (err) => /모르는 행동: reqest/.test(String(err.stderr)),
  )
})
