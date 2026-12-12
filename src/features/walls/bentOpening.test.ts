// Glass on a curved wall bends with it: the wall pieces over it, and the rules that let it span the curve.
import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS, WALL_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import type { Opening, OpeningPreset, Wall } from '../../core/types'
import { arcOf } from './arc'
import { wallPrisms } from './footprint'
import { bendWall } from './graph'
import { addOpening, docWith } from './testDocs'
import { alongStations, bendsWithWall, flatOpeningFits, wallLength } from './wallMath'
import { wallBoxes } from './wallShape'

const RADIUS = 6 / Math.PI
/** a 6 m wall bent to a half circle */
const halfCircle = (): Wall => ({ ...docWith({ w: [0, 0, 2 * RADIUS, 0] }).walls.w, bulge: RADIUS })

const opening = (preset: OpeningPreset, offset: number, patch: Partial<Opening> = {}): Opening => ({
  id: preset,
  wallId: 'w',
  offset,
  flip: false,
  frame: { kind: 'painted', color: '#f6f1e7' },
  leaf: { kind: 'wood', color: '#b98a5e' },
  ...structuredClone(OPENING_PRESETS[preset]),
  ...patch,
})

describe('bendsWithWall', () => {
  it('is true for every fill since v16 (SPEC v16 rule 7)', () => {
    expect(bendsWithWall({ fill: 'glass' })).toBe(true)
    expect(bendsWithWall({ fill: 'door' })).toBe(true)
    expect(bendsWithWall({ fill: 'doubleDoor' })).toBe(true)
    expect(bendsWithWall({ fill: 'none' })).toBe(true)
  })
})

describe('alongStations', () => {
  it('samples a curved wall at its own stations, ends included', () => {
    const wall = halfCircle()
    const all = alongStations(wall, 0, wallLength(wall))
    expect(all.length).toBeGreaterThan(10)
    expect(all[0]).toBe(0)
    expect(all.at(-1)).toBeCloseTo(6)
    expect(alongStations(wall, 1.1, 1.9)[0]).toBe(1.1)
    expect(alongStations(wall, 1.1, 1.9).at(-1)).toBe(1.9)
  })

  it('is just the two ends on a straight wall', () => {
    expect(alongStations(docWith({ w: [0, 0, 4, 0] }).walls.w, 1, 3)).toEqual([1, 3])
  })
})

describe('wallBoxes over a bent opening', () => {
  const glass = opening('windowSmall', 3, { width: 4, sill: 0.5, height: 1 })

  it('flags the pieces over glass as bent, and nothing else', () => {
    const boxes = wallBoxes(6, [glass], WALL_HEIGHT, [0, 0])
    const over = boxes.filter((b) => b.overOpening)
    expect(over).toHaveLength(2)
    expect(over.every((b) => b.bent)).toBe(true)
    expect(boxes.filter((b) => !b.overOpening).some((b) => b.bent)).toBe(false)
  })

  it('bends the pieces over a door too (SPEC v16 rule 7)', () => {
    const boxes = wallBoxes(6, [opening('door', 3)], WALL_HEIGHT, [0, 0])
    expect(boxes.filter((b) => b.overOpening).every((b) => b.bent)).toBe(true)
  })
})

describe('wallPrisms over a bent opening', () => {
  /** how far a prism corner stands from the wall's own centre line, as a distance from the circle's centre */
  const radii = (wall: Wall, prism: { corners: { x: number; z: number }[] }) => {
    const { center } = arcOf(wall)!
    return prism.corners.map((c) => Math.hypot(c.x - center.x, c.z - center.z))
  }

  it('follows the arc below and above a glass opening', () => {
    const wall = halfCircle()
    const glass = opening('windowSmall', 3, { width: 5.8, sill: 0.5, height: 1 })
    const prisms = wallPrisms(wall, [glass], WALL_HEIGHT, [0, 0])
    const below = prisms.filter((p) => p.top <= 0.5 + 1e-9)
    // The wall's own samples, not one chord: a flat 5.8 m piece would be a single quad.
    expect(below.length).toBeGreaterThan(10)
    for (const prism of below) {
      for (const r of radii(wall, prism)) expect(Math.abs(r - RADIUS)).toBeLessThanOrEqual(WALL_THICKNESS / 2 + 1e-6)
    }
  })

  it('follows the arc over a door-sized bare hole too (SPEC v16 rule 7)', () => {
    const wall = halfCircle()
    const hole = opening('door', 3, { fill: 'none', width: 0.9, sill: 0.5, height: 1 })
    const prisms = wallPrisms(wall, [hole], WALL_HEIGHT, [0, 0])
    const below = prisms.filter((p) => p.top <= 0.5 + 1e-9)
    expect(below.length).toBeGreaterThan(1)
    for (const prism of below) {
      for (const r of radii(wall, prism)) expect(Math.abs(r - RADIUS)).toBeLessThanOrEqual(WALL_THICKNESS / 2 + 1e-6)
    }
  })
})

describe('what stops being asked of glass on a curve', () => {
  it('still refuses a wide door on the curve', () => {
    expect(flatOpeningFits(halfCircle(), 3, 5.8)).toBe(false)
  })

  it('lets bendWall bend a wall holding glass as wide as the wall allows', () => {
    const flat = docWith({ w: [0, 0, 2 * RADIUS, 0] })
    // Straight, the wall is 3.82 m long: glass 3.6 m wide fits within the 0.1 m margins.
    addOpening(flat, 'g', 'w', 1.9098, 'windowSmall')
    Object.assign(flat.openings.g, { width: 3.6, sill: 0.5, height: 1 })
    const bent = bendWall(flat, 'w', RADIUS * 0.5)
    expect(bent).toHaveProperty('doc')
    // v16: the same hole as a bare hole bends with it too (SPEC v16 rule 7).
    Object.assign(flat.openings.g, { fill: 'none' })
    expect(bendWall(flat, 'w', RADIUS * 0.5)).toHaveProperty('doc')
  })
})
