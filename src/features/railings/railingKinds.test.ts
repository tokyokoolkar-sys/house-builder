import { describe, expect, it } from 'vitest'
import { RAILING_FENCE_MAX, RAILING_MAX } from '../../core/constants'
import { builtKind, FENCE_KINDS, isFence, RAILING_KINDS, railingMax } from './railingKinds'
import { clampRailingHeight, stepRailingHeight } from './railingSettings'

describe('railing kinds (SPEC v19 rule 7)', () => {
  it('adds the four fences after the v15 kinds', () => {
    expect(RAILING_KINDS).toEqual(['bars', 'glass', 'solid', 'picket', 'slatted', 'panel', 'wire'])
    expect(FENCE_KINDS.every(isFence)).toBe(true)
    expect(['bars', 'glass', 'solid'].some((kind) => isFence(kind as never))).toBe(false)
  })

  it('lets a fence go to 1.8 m and keeps the others at 1.5', () => {
    expect(RAILING_FENCE_MAX).toBe(1.8)
    for (const kind of FENCE_KINDS) expect(railingMax(kind)).toBe(1.8)
    for (const kind of ['bars', 'glass', 'solid'] as const) expect(railingMax(kind)).toBe(RAILING_MAX)
  })

  it('holds the card and tool heights to the kind', () => {
    expect(clampRailingHeight(1.75, 'picket')).toBeCloseTo(1.75, 9)
    expect(clampRailingHeight(1.75, 'bars')).toBe(1.5)
    expect(stepRailingHeight(1.8, 1, 'wire')).toBeCloseTo(1.8, 9)
    expect(stepRailingHeight(1.5, 1, 'glass')).toBe(1.5)
  })

  it('builds a fence as the solid kind until the fences have their own geometry', () => {
    for (const kind of FENCE_KINDS) expect(builtKind(kind)).toBe('solid')
    expect(builtKind('glass')).toBe('glass')
  })
})
