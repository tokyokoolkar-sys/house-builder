// v55 (SPEC v55 rules 41 and 42): every look has one picture in its strip.
import { existsSync, readdirSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { RAILING_LOOKS } from '../railings/railingLook'
import { RAILING_PICTURES, STAIR_PICTURES, stairLookOf, VOID_PICTURES, WAITING } from './pictures'

describe('the strip', () => {
  it('has a picture for every look a railing can have, in the same order', () => {
    expect(RAILING_PICTURES.map(({ look }) => look)).toEqual(RAILING_LOOKS)
  })

  // Made by scripts/part-pictures.mjs, which says how to run it.
  it('finds each picture it names in public/pictures but those that wait, and none that nothing names, all under 400 KB', () => {
    const folder = 'public/pictures'
    const there = existsSync(folder) ? readdirSync(folder) : []
    const named = new Set([...STAIR_PICTURES, ...RAILING_PICTURES, ...VOID_PICTURES].flatMap(({ file }) => file ?? []))
    expect(WAITING.filter((file) => !named.has(file))).toEqual([])
    expect(there.sort()).toEqual([...named].filter((file) => !WAITING.includes(file)).map((file) => `${file}.webp`).sort())
    expect(there.reduce((sum, name) => sum + statSync(`${folder}/${name}`).size, 0)).toBeLessThan(400_000)
  })

  it('names no two pictures of a strip alike', () => {
    for (const strip of [STAIR_PICTURES, RAILING_PICTURES, VOID_PICTURES]) expect(new Set(strip.map(({ name }) => name)).size).toBe(strip.length)
  })

  it('knows a spiral from its shape, whatever style it once had', () => {
    expect([{ kind: 'spiral', style: 'glass' }, { style: 'glass' }, {}].map((stair) => stairLookOf(stair as Parameters<typeof stairLookOf>[0]))).toEqual(['spiral', 'glass', 'plain'])
  })
})
