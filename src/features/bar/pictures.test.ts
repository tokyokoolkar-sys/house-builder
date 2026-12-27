// v55 (SPEC v55 rules 41 and 42): every look has one picture in its strip.
import { describe, expect, it } from 'vitest'
import { RAILING_LOOKS } from '../railings/railingLook'
import { RAILING_PICTURES, STAIR_PICTURES, stairLookOf, VOID_PICTURES } from './pictures'

describe('the strip', () => {
  it('has a picture for every look a railing can have, in the same order', () => {
    expect(RAILING_PICTURES.map(({ look }) => look)).toEqual(RAILING_LOOKS)
  })

  it('names no two pictures of a strip alike', () => {
    for (const strip of [STAIR_PICTURES, RAILING_PICTURES, VOID_PICTURES]) expect(new Set(strip.map(({ name }) => name)).size).toBe(strip.length)
  })

  it('knows a spiral from its shape, whatever style it once had', () => {
    expect([{ kind: 'spiral', style: 'glass' }, { style: 'glass' }, {}].map((stair) => stairLookOf(stair as Parameters<typeof stairLookOf>[0]))).toEqual(['spiral', 'glass', 'plain'])
  })
})
