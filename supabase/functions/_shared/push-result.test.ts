import { assertEquals } from '@std/assert'
import { classifyPushResponse, parseSendPushRequest } from './push-result.ts'

Deno.test('classifyPushResponse', () => {
  assertEquals(classifyPushResponse(201), 'ok')
  assertEquals(classifyPushResponse(200), 'ok')
  assertEquals(classifyPushResponse(404), 'gone')
  assertEquals(classifyPushResponse(410), 'gone')
  assertEquals(classifyPushResponse(500), 'failed')
  assertEquals(classifyPushResponse(429), 'failed')
  assertEquals(classifyPushResponse(400), 'failed')
})

Deno.test('parseSendPushRequest accepts valid', () => {
  assertEquals(parseSendPushRequest({ kind: 'test' }), { kind: 'test', delaySeconds: 0 })
  assertEquals(parseSendPushRequest({ kind: 'test', delaySeconds: 0 }), { kind: 'test', delaySeconds: 0 })
  assertEquals(parseSendPushRequest({ kind: 'test', delaySeconds: 10 }), { kind: 'test', delaySeconds: 10 })
})

Deno.test('parseSendPushRequest rejects invalid', () => {
  for (const bad of [null, undefined, 'x', 5, [], {}, { kind: 'x' }, { kind: 'test', delaySeconds: 5 },
    { kind: 'test', delaySeconds: '10' }, { kind: 'test', delaySeconds: null }, { kind: 'test', delaySeconds: -1 }]) {
    assertEquals(parseSendPushRequest(bad), null, JSON.stringify(bad))
  }
})

Deno.test('parseSendPushRequest outboxId', () => {
  assertEquals(parseSendPushRequest({ outboxId: 5 }), { outboxId: 5 })
  for (const bad of [{ outboxId: 0 }, { outboxId: '5' }, { outboxId: 1.5 }, { outboxId: -1 }, { outboxId: null }]) {
    assertEquals(parseSendPushRequest(bad), null, JSON.stringify(bad))
  }
})
