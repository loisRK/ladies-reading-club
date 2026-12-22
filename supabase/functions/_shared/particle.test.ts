import { assertEquals } from '@std/assert'
import { particle } from './particle.ts'

Deno.test('particle 이/가', () => {
  assertEquals(particle('모모', '이'), '가')
  assertEquals(particle('밤톨', '이'), '이')
})
Deno.test('particle 을/를', () => {
  assertEquals(particle('고래', '을'), '를')
  assertEquals(particle('궤도', '을'), '를')
  assertEquals(particle('주와 연', '을'), '을')
})
Deno.test('particle 로/으로 (ㄹ 받침은 로)', () => {
  assertEquals(particle('보리', '로'), '로')
  assertEquals(particle('밤톨', '로'), '로')
  assertEquals(particle('콩', '로'), '으로')
})
Deno.test('particle-non-hangul', () => {
  assertEquals(particle('Dune', '을'), '을(를)')
  assertEquals(particle('1984', '이'), '이(가)')
  assertEquals(particle('Dune', '로'), '(으)로')
  assertEquals(particle('', '이'), '')
})
