import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import type { OpeningSpec } from '../../core/types'
import { patchSpec, presetOf, stepped } from './spec'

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

describe('stepped', () => {
  it('adds a size step without float noise', () => {
    expect(stepped(0.8, 1)).toBe(0.9)
    expect(stepped(1.2, -1)).toBe(1.1)
    expect(stepped(0.2, 1)).toBe(0.3)
    expect(stepped(0.95, 1)).toBe(1.05)
  })
})

describe('presetOf', () => {
  it('names the preset a spec still matches', () => {
    expect(presetOf(structuredClone(OPENING_PRESETS.windowTall))).toBe('windowTall')
    expect(presetOf(structuredClone(OPENING_PRESETS.doubleDoor))).toBe('doubleDoor')
  })

  it('names none once anything that shows has changed', () => {
    expect(presetOf({ ...OPENING_PRESETS.door, width: 1 })).toBeNull()
    expect(presetOf({ ...OPENING_PRESETS.windowSmall, fill: 'none' })).toBeNull()
    expect(presetOf({ ...OPENING_PRESETS.windowSmall, style: 'modern' })).toBeNull()
    expect(presetOf({ ...OPENING_PRESETS.windowSmall, panes: { across: 2, down: 1 } })).toBeNull()
  })

  it('ignores style and panes where there is no glass', () => {
    expect(presetOf({ ...OPENING_PRESETS.door, style: 'modern', panes: { across: 4, down: 2 } })).toBe('door')
  })
})
