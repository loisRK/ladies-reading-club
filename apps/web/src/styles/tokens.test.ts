/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { tokens } from './tokens'

// vitest 는 apps/web 에서 실행된다
const css = readFileSync(resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8')

function cssVar(name: string): string {
  const m = css.match(new RegExp(`--${name}:\\s*([^;]+);`))
  if (!m?.[1]) throw new Error(`--${name} not found in tokens.css`)
  return m[1].trim()
}

describe('tokens.ts 는 tokens.css 와 같은 값', () => {
  it.each([
    ['canvas', tokens.canvas],
    ['primary', tokens.primary],
    ['on-primary', tokens.onPrimary],
  ])('--%s', (name, value) => {
    expect(value).toBe(cssVar(name))
  })
})
