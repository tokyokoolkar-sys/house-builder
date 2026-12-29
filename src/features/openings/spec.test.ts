import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import type { OpeningSpec } from '../../core/types'
import { patchSpec } from './spec'

const window: OpeningSpec = { ...OPENING_PRESETS.windowSmall, width: 0.4, height: 0.8, sill: 1.2 }

describe('patchSpec', () => {
  it('stands a new door on the floor and clamps it into the door limits', () => {
    expect(patchSpec(window, { fill: 'door' })).toMatchObject({ fill: 'door', sill: 0, height: 1.9, width: 0.6 })
    expect(patchSpec(window, { fill: 'doubleDoor' })).toMatchObject({ fill: 'doubleDoor', sill: 0, height: 1.9, width: 1 })
    const tall = patchSpec({ ...window, width: 2, height: 2.9, sill: 0 }, { fill: 'door' })
    expect(tall).toMatchObject({ height: 2.6, width: 2 })
  })

  it('makes a window through two storeys a door its own storey has room for (SPEC v56 rule 18)', () => {
    expect(patchSpec({ ...window, width: 1, height: 5.5, sill: 0 }, { fill: 'doubleDoor' }).height).toBe(2.6)
  })

  it('leaves a tall door its height when its leaves change (SPEC v56 rule 17)', () => {
    expect(patchSpec({ ...OPENING_PRESETS.door, height: 3.5 }, { fill: 'doubleDoor' })).toMatchObject({ fill: 'doubleDoor', height: 3.5 })
  })

  it('leaves the size alone for glass and holes', () => {
    for (const fill of ['glass', 'none'] as const) {
      expect(patchSpec(window, { fill })).toEqual({ ...window, fill })
    }
  })

  it('only clamps when the fill is what changed', () => {
    // A door stepped too short must be refused by the rules, not silently clamped back.
    expect(patchSpec(OPENING_PRESETS.door, { height: 1.8 }).height).toBe(1.8)
  })

  it('does not change the spec it was given', () => {
    const spec = structuredClone(window)
    patchSpec(spec, { fill: 'door' })
    expect(spec).toEqual(window)
  })
})
