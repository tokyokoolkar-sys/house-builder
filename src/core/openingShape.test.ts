import { describe, expect, it } from 'vitest'
import { archRise, facadeLimits, glassFixed, openingShape, shapeOutline, springing } from './openingShape'
import { DEFAULT_GLASS } from './constants'
import type { Facade, Opening, OpeningSpec } from './types'

const spec = (patch: Partial<OpeningSpec> = {}): OpeningSpec => ({
  width: 1,
  height: 2,
  sill: 0.5,
  fill: 'none',
  style: 'classic',
  panes: { across: 1, down: 1 },
  ...patch,
})

const dist = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z)

describe('openingShape', () => {
  it('is a rectangle when no shape is set', () => {
    expect(openingShape(spec())).toBe('rect')
    expect(openingShape(spec({ shape: 'arch' }))).toBe('arch')
    expect(openingShape(spec({ shape: 'round' }))).toBe('round')
  })
})

describe('archRise', () => {
  it('is a semicircle when no rise is set: half the width', () => {
    expect(archRise(spec({ shape: 'arch' }))).toBe(0.5)
  })

  it('keeps a rise that fits, and pulls one above the height down to it', () => {
    expect(archRise(spec({ shape: 'arch', rise: 0.3 }))).toBe(0.3)
    expect(archRise(spec({ width: 2, height: 1, shape: 'arch', rise: 1.5 }))).toBe(1)
  })

  it('pulls a rise below ARCH_RISE_MIN up to it', () => {
    expect(archRise(spec({ shape: 'arch', rise: 0.001 }))).toBe(0.05)
  })

  it('is zero for a rectangle or a circle, whatever rise they carry', () => {
    expect(archRise(spec({ rise: 0.3 }))).toBe(0)
    expect(archRise(spec({ shape: 'round', rise: 0.3 }))).toBe(0)
  })
})

describe('springing', () => {
  it('is where an arch’s jambs end: its height less its rise', () => {
    expect(springing(spec({ shape: 'arch', rise: 0.5 }))).toBe(1.5)
  })

  it('is the full height for a rectangle, and the middle for a circle', () => {
    expect(springing(spec())).toBe(2)
    expect(springing(spec({ width: 1, height: 1, shape: 'round' }))).toBe(0.5)
  })
})

describe('shapeOutline', () => {
  it('is the four corners of a rectangle, counter-clockwise from the bottom left', () => {
    expect(shapeOutline(spec())).toEqual([
      { x: -0.5, z: 0 },
      { x: 0.5, z: 0 },
      { x: 0.5, z: 2 },
      { x: -0.5, z: 2 },
    ])
  })

  it('draws an arch’s head through its top corners and over its top at the rise', () => {
    const outline = shapeOutline(spec({ shape: 'arch', rise: 0.5 }))
    expect(outline[0]).toEqual({ x: -0.5, z: 0 })
    expect(outline[1]).toEqual({ x: 0.5, z: 0 })
    // The head's top is at the rise above the springing line (1.5 m), the centre of the arc at 1.5 m.
    const apex = outline.reduce((top, p) => (p.z > top.z ? p : top))
    expect(apex.x).toBeCloseTo(0, 9)
    expect(apex.z).toBeCloseTo(2, 9)
    for (const p of outline.slice(2)) expect(p.z).toBeGreaterThanOrEqual(1.5 - 1e-9)
  })

  it('samples a 0.6 × 0.3 arch’s head on its circle, no more than 5 cm apart along the curve', () => {
    const outline = shapeOutline(spec({ width: 0.6, height: 0.3, shape: 'arch' }))
    // Its springing is at the sill, so the head is a half circle of radius 0.3 round the origin.
    for (const p of outline.slice(1)) expect(Math.hypot(p.x, p.z)).toBeCloseTo(0.3, 9)
    const head = outline.slice(1)
    for (let i = 1; i < head.length; i++) expect(dist(head[i - 1], head[i])).toBeLessThanOrEqual(0.05 + 1e-9)
    // At least 16 per half circle.
    expect(head.length).toBeGreaterThanOrEqual(16)
  })

  it('starts a circle at its bottom point, samples it at least 16 per half circle, and closes it', () => {
    const ring = shapeOutline(spec({ width: 1, height: 1, shape: 'round' }))
    expect(ring[0].x).toBeCloseTo(0, 9)
    expect(ring[0].z).toBeCloseTo(0, 9)
    expect(ring.length).toBeGreaterThanOrEqual(32)
    for (const p of ring) expect(Math.hypot(p.x, p.z - 0.5)).toBeCloseTo(0.5, 9)
    expect(dist(ring[ring.length - 1], ring[0])).toBeLessThanOrEqual(0.05 + 1e-9)
  })
})

describe('facadeLimits', () => {
  const layer: Facade = {
    kind: 'louvreV',
    gap: 0.05,
    depth: 0.1,
    size: 0.05,
    spacing: 0.15,
    finish: { kind: 'painted', color: '#f6f1e7' },
  }

  it('leaves a layer within its limits as it is', () => {
    expect(facadeLimits(layer)).toEqual(layer)
  })

  it('pulls each number into its limits', () => {
    expect(facadeLimits({ ...layer, gap: 9, depth: 0, size: 5 })).toEqual({ ...layer, gap: 1, depth: 0.02, size: 0.3, spacing: 0.31 }) // v36: the gap reaches 1 m
  })

  it('keeps the spacing at least the size plus 1 cm', () => {
    expect(facadeLimits({ ...layer, size: 0.05, spacing: 0.02 }).spacing).toBeCloseTo(0.06, 9)
    expect(facadeLimits({ ...layer, size: 0.2, spacing: 0.1 }).spacing).toBeCloseTo(0.21, 9)
  })

  it('keeps "over openings" for louvres only', () => {
    expect(facadeLimits({ ...layer, overOpenings: true }).overOpenings).toBe(true)
    expect(facadeLimits({ ...layer, kind: 'screen', overOpenings: true })).not.toHaveProperty('overOpenings')
    expect(facadeLimits({ ...layer, kind: 'boards', overOpenings: true })).not.toHaveProperty('overOpenings')
  })
})

/** A glass opening (or a door, with `fill`) with the glazing and glass given. */
const pane = (patch: Partial<Pick<Opening, 'fill' | 'glazing' | 'glass'>> = {}): Pick<Opening, 'fill' | 'glazing' | 'glass'> => ({
  fill: 'glass',
  ...patch,
})
const blocks = { ...DEFAULT_GLASS, pattern: 'blocks' as const }

describe('glassFixed (SPEC v25 V5)', () => {
  it.each([
    ['no glazing, no glass (the default glass)', pane(), false],
    ['no glazing, plain glass', pane({ glass: { ...DEFAULT_GLASS } }), false],
    ['no glazing, block glass', pane({ glass: blocks }), true],
    ['sliding, block glass', pane({ glass: blocks, glazing: 'sliding' }), false],
    ['fixed, plain glass', pane({ glazing: 'fixed' }), true],
    ['fixed, a door', { fill: 'door' as const, glazing: 'fixed' as const }, false],
  ])('%s is %s', (_name, opening, fixed) => {
    expect(glassFixed(opening)).toBe(fixed)
  })
})
