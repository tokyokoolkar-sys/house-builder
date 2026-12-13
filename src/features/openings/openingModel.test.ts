import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import type { OpeningPreset, OpeningSpec } from '../../core/types'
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
    expect(ofMaterial(parts, 'leaf')).toHaveLength(1)
    expect(ofMaterial(parts, 'brass')).toHaveLength(1)
    expect(ofMaterial(parts, 'glass')).toHaveLength(0)
  })

  it('gives a double door two leaves and two handles', () => {
    const parts = openingParts(OPENING_PRESETS.doubleDoor, false)
    expect(ofMaterial(parts, 'leaf')).toHaveLength(2)
    expect(ofMaterial(parts, 'brass')).toHaveLength(2)
  })

  it('moves the leaf to the other face and the handle to the other hand when flipped', () => {
    const plain = openingParts(OPENING_PRESETS.door, false)
    const flipped = openingParts(OPENING_PRESETS.door, true)
    const [leaf] = ofMaterial(plain, 'leaf')
    const [leafFlipped] = ofMaterial(flipped, 'leaf')
    expect(Math.sign(leafFlipped.position[2])).toBe(-Math.sign(leaf.position[2]))
    const [handle] = ofMaterial(plain, 'brass')
    const [handleFlipped] = ofMaterial(flipped, 'brass')
    expect(Math.sign(handleFlipped.position[0])).toBe(-Math.sign(handle.position[0]))
    expect(Math.sign(handleFlipped.position[2])).toBe(-Math.sign(handle.position[2]))
  })

  it('puts a single door leaf above the floor', () => {
    const [leaf] = ofMaterial(openingParts(OPENING_PRESETS.door, false), 'leaf')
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

describe('holes and modern windows', () => {
  const modern: OpeningSpec = { ...OPENING_PRESETS.windowSmall, width: 1.6, height: 1, style: 'modern', panes: { across: 4, down: 2 } }

  it('puts nothing in a bare hole', () => {
    expect(openingParts({ ...modern, fill: 'none' }, false)).toEqual([])
  })

  it('frames modern glass 3 cm thin with no sill ledge', () => {
    const parts = openingParts(modern, false)
    // Nothing reaches past the hole: no ledge.
    for (const part of parts) {
      expect(Math.abs(part.position[0]) + part.size[0] / 2).toBeLessThanOrEqual(modern.width / 2 + 1e-9)
      expect(Math.abs(part.position[1]) + part.size[1] / 2).toBeLessThanOrEqual(modern.height / 2 + 1e-9)
    }
    const members = ofMaterial(parts, 'frame').filter((part) => part.size[2] === FRAME_DEPTH)
    expect(members.map((part) => Math.min(part.size[0], part.size[1]))).toEqual([0.03, 0.03, 0.03, 0.03])
  })

  it('divides modern 4 x 2 glass with three upright and one level 2 cm bar', () => {
    const bars = ofMaterial(openingParts(modern, false), 'frame').filter((part) => part.size[2] < FRAME_DEPTH)
    expect(bars.filter((bar) => bar.size[0] === 0.02).map((bar) => bar.position[0])).toHaveLength(3)
    expect(bars.filter((bar) => bar.size[1] === 0.02)).toHaveLength(1)
    expect(ofMaterial(openingParts(modern, false), 'glass')).toHaveLength(1)
  })

  it('leaves a classic window with its 5 cm frame and ledge, and a door with its own frame whatever the style', () => {
    const classic = openingParts({ ...modern, style: 'classic' }, false)
    expect(classic.some((part) => part.size[0] > modern.width)).toBe(true)
    const jamb = (parts: OpeningPart[]) => ofMaterial(parts, 'frame')[0].size[0]
    expect(jamb(classic)).toBe(0.05)
    expect(jamb(openingParts({ ...OPENING_PRESETS.door, style: 'modern' }, false))).toBe(0.05)
  })

  it('keeps a resized door leaf and handle inside the new hole, the handle 1 m up', () => {
    for (const spec of [
      { ...OPENING_PRESETS.door, width: 0.6, height: 1.9 },
      { ...OPENING_PRESETS.door, width: 2, height: 2.6 },
    ]) {
      const parts = openingParts(spec, false)
      const [leaf] = ofMaterial(parts, 'leaf')
      const [handle] = ofMaterial(parts, 'brass')
      expect(leaf.size[1]).toBeCloseTo(spec.height - 0.055)
      expect(leaf.size[0]).toBeCloseTo(spec.width - 0.11)
      expect(Math.abs(handle.position[0])).toBeLessThan(leaf.size[0] / 2)
      expect(handle.position[1] + spec.height / 2).toBeCloseTo(1)
    }
  })
})

describe('openingParts with more panes than fit (SPEC v21 rule P1)', () => {
  // A mullion is a frame bar shallower than a frame; a vertical one is taller than it is wide.
  const verticalBars = (parts: OpeningPart[]) => ofMaterial(parts, 'frame').filter((part) => part.size[2] < FRAME_DEPTH && part.size[1] > part.size[0])
  const grid = (width: number): OpeningSpec => ({ ...OPENING_PRESETS.windowSmall, fill: 'glass', width, height: 1, panes: { across: 12, down: 1 } })

  it('draws only the panes that fit a 0.3 m window: 4 panes, 3 bars', () => {
    expect(verticalBars(openingParts(grid(0.3), false))).toHaveLength(3)
  })

  it('draws all 12 panes on a 3 m window: 11 bars', () => {
    expect(verticalBars(openingParts(grid(3), false))).toHaveLength(11)
  })
})
