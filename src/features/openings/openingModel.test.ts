import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import type { OpeningPreset } from '../../core/types'
import { FRAME_DEPTH, openingParts, type OpeningPart } from './openingModel'

const kinds: OpeningPreset[] = ['door', 'doubleDoor', 'windowSmall', 'windowTall']
const ofMaterial = (parts: OpeningPart[], material: OpeningPart['material']) =>
  parts.filter((part) => part.material === material)

describe('openingParts', () => {
  it.each(kinds)('keeps every opaque part inside the hole the wall cut (%s)', (kind) => {
    const { width, height } = OPENING_PRESETS[kind]
    for (const part of openingParts(OPENING_PRESETS[kind], false)) {
      if (part.material === 'glass') continue
      // The sill ledge is the one part that is wider than the hole and sits below it.
      if (part.material === 'frame' && part.size[0] > width) continue
      const halfWidth = width / 2
      const halfHeight = height / 2
      expect(Math.abs(part.position[0]) + part.size[0] / 2).toBeLessThanOrEqual(halfWidth + 1e-9)
      expect(part.position[1] + part.size[1] / 2).toBeLessThanOrEqual(halfHeight + 1e-9)
    }
  })

  it('makes frames reach past both faces of the wall', () => {
    for (const part of ofMaterial(openingParts(OPENING_PRESETS.door, false), 'frame')) {
      expect(part.size[2]).toBe(FRAME_DEPTH)
    }
  })

  it('gives a door a leaf and a handle, and no glass', () => {
    const parts = openingParts(OPENING_PRESETS.door, false)
    expect(ofMaterial(parts, 'wood')).toHaveLength(1)
    expect(ofMaterial(parts, 'brass')).toHaveLength(1)
    expect(ofMaterial(parts, 'glass')).toHaveLength(0)
  })

  it('gives a double door two leaves and two handles', () => {
    const parts = openingParts(OPENING_PRESETS.doubleDoor, false)
    expect(ofMaterial(parts, 'wood')).toHaveLength(2)
    expect(ofMaterial(parts, 'brass')).toHaveLength(2)
  })

  it('moves the leaf to the other face and the handle to the other hand when flipped', () => {
    const plain = openingParts(OPENING_PRESETS.door, false)
    const flipped = openingParts(OPENING_PRESETS.door, true)
    const [leaf] = ofMaterial(plain, 'wood')
    const [leafFlipped] = ofMaterial(flipped, 'wood')
    expect(Math.sign(leafFlipped.position[2])).toBe(-Math.sign(leaf.position[2]))
    const [handle] = ofMaterial(plain, 'brass')
    const [handleFlipped] = ofMaterial(flipped, 'brass')
    expect(Math.sign(handleFlipped.position[0])).toBe(-Math.sign(handle.position[0]))
    expect(Math.sign(handleFlipped.position[2])).toBe(-Math.sign(handle.position[2]))
  })

  it('puts a single door leaf above the floor', () => {
    const [leaf] = ofMaterial(openingParts(OPENING_PRESETS.door, false), 'wood')
    expect(leaf.position[1] - leaf.size[1] / 2).toBeGreaterThan(-OPENING_PRESETS.door.height / 2)
  })

  it('gives windows glass that does not cast a shadow', () => {
    for (const kind of ['windowSmall', 'windowTall'] as const) {
      const [glass] = ofMaterial(openingParts(OPENING_PRESETS[kind], false), 'glass')
      expect(glass.castShadow).toBe(false)
    }
  })

  it('gives only the tall window a mullion', () => {
    const mullions = (kind: OpeningPreset) =>
      openingParts(OPENING_PRESETS[kind], false).filter((p) => p.material === 'frame' && p.position[0] === 0 && p.position[1] === 0)
    expect(mullions('windowSmall')).toHaveLength(0)
    expect(mullions('windowTall')).toHaveLength(1)
  })
})
