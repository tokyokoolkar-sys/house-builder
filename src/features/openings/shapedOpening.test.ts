// v16: the frame, glass and leaves of arched and round openings, and openings bent along a curved wall (SPEC v16 rules 6, 7).
import { describe, expect, it } from 'vitest'
import { shapeOutline, springing } from '../../core/openingShape'
import type { Opening, OpeningSpec, Wall } from '../../core/types'
import { arcLength, arcOf, closestAlong } from '../walls/arc'
import { wallPrisms } from '../walls/footprint'
import { bentOpeningParts } from './bentOpening'
import { DEFAULT_SITE, FRAME_WIDTH, openingParts, openingSite, type OpeningPart } from './openingModel'

const spec = (patch: Partial<OpeningSpec>): OpeningSpec => ({
  width: 1,
  height: 2.1,
  sill: 0,
  fill: 'glass',
  style: 'classic',
  panes: { across: 1, down: 1 },
  ...patch,
})
const archWindow = (patch: Partial<OpeningSpec> = {}) => spec({ shape: 'arch', width: 1, height: 1.6, rise: 0.5, sill: 0.8, ...patch })

type P = { x: number; z: number }
/** The outline in the parts' frame: y from the opening's middle. */
const outlineOf = (s: OpeningSpec): P[] => shapeOutline(s).map((p) => ({ x: p.x, z: p.z - s.height / 2 }))
const asPoints = (part: OpeningPart): P[] => part.outline!.map(([x, y]) => ({ x, z: y }))

/** How far inside a convex, counter-clockwise outline p is; negative outside. */
function depth(corners: readonly P[], p: P): number {
  return Math.min(
    ...corners.flatMap((a, i) => {
      const b = corners[(i + 1) % corners.length]
      const length = Math.hypot(b.x - a.x, b.z - a.z)
      return length < 1e-9 ? [] : [((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)) / length]
    }),
  )
}

/** The distance from p to the outline's edges. */
function distanceTo(outline: readonly P[], p: P): number {
  return Math.min(
    ...outline.map((a, i) => {
      const b = outline[(i + 1) % outline.length]
      const [dx, dz] = [b.x - a.x, b.z - a.z]
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
      return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t)
    }),
  )
}

describe('an arched window', () => {
  it('has glass filling the shape inside its frame: a frame width in from the outline all round, within 1 mm', () => {
    const s = archWindow()
    const glass = openingParts(s, false).filter((part) => part.material === 'glass')
    expect(glass).toHaveLength(1)
    const outline = outlineOf(s)
    for (const p of asPoints(glass[0])) {
      expect(depth(outline, p)).toBeGreaterThan(0)
      expect(Math.abs(distanceTo(outline, p) - FRAME_WIDTH)).toBeLessThan(0.001)
    }
    // It reaches into the head: no square corner left, no flat top under it.
    expect(Math.abs(Math.max(...asPoints(glass[0]).map((p) => p.z)) - (s.height / 2 - FRAME_WIDTH))).toBeLessThan(0.001)
  })

  it('keeps the crossbars of a 2-down window inside the outline', () => {
    const s = archWindow({ panes: { across: 3, down: 2 } })
    const outline = outlineOf(s)
    const bars = openingParts(s, false).filter((part) => part.material === 'frame' && part.outline && part.size[2] < DEFAULT_SITE.frameDepth)
    // One crossbar and two bars across, each cut to the glass.
    expect(bars).toHaveLength(3)
    for (const p of bars.flatMap(asPoints)) expect(depth(outline, p)).toBeGreaterThan(-1e-9)
  })

  it('bends its frame head along the arch, on jambs that end at the springing', () => {
    const s = archWindow()
    const parts = openingParts(s, false)
    const head = parts.filter((part) => part.material === 'frame' && part.outline && part.size[2] === DEFAULT_SITE.frameDepth)
    expect(head.length).toBeGreaterThanOrEqual(16)
    const outline = outlineOf(s)
    for (const p of head.flatMap(asPoints)) {
      expect(depth(outline, p)).toBeGreaterThan(-1e-9)
      expect(p.z).toBeGreaterThan(springing(s) - s.height / 2 - FRAME_WIDTH)
    }
    const jambs = parts.filter((part) => part.material === 'frame' && !part.outline && part.size[0] === FRAME_WIDTH && part.size[1] !== FRAME_WIDTH)
    expect(jambs.map((part) => part.size[1])).toEqual([springing(s), springing(s)])
  })

  it('keeps a classic ledge under its sill', () => {
    const ledge = openingParts(archWindow(), false).find((part) => part.size[0] > 1)
    expect(ledge!.position[1] + ledge!.size[1] / 2).toBeCloseTo(-archWindow().height / 2, 9)
  })
})

describe('a round window', () => {
  it('has a ring for a frame and round glass', () => {
    const s = spec({ shape: 'round', width: 0.8, height: 0.8, sill: 1 })
    const parts = openingParts(s, false, DEFAULT_SITE)
    const ring = parts.filter((part) => part.material === 'frame' && part.outline)
    expect(ring.length).toBeGreaterThanOrEqual(32)
    for (const p of ring.flatMap(asPoints)) {
      const r = Math.hypot(p.x, p.z)
      expect(r).toBeLessThanOrEqual(0.4 + 1e-9)
      expect(r).toBeGreaterThanOrEqual(0.4 - FRAME_WIDTH - 1e-9)
    }
    const glass = parts.find((part) => part.material === 'glass')!
    for (const p of asPoints(glass)) expect(Math.hypot(p.x, p.z)).toBeCloseTo(0.4 - FRAME_WIDTH, 9)
  })
})

describe('an arched door', () => {
  const door = (fill: 'door' | 'doubleDoor', width: number) => spec({ shape: 'arch', fill, width, height: 2.2, rise: 0.4 })

  it('has a leaf whose head follows the arch inside the frame', () => {
    const s = door('door', 1)
    const [leaf] = openingParts(s, false).filter((part) => part.material === 'leaf')
    const outline = outlineOf(s)
    const points = asPoints(leaf)
    for (const p of points) expect(distanceTo(outline, p) >= FRAME_WIDTH - 0.001 || p.z < -s.height / 2 + 0.01).toBe(true)
    // It rises above the springing, round under the head.
    expect(Math.max(...points.map((p) => p.z))).toBeGreaterThan(springing(s) - s.height / 2 + 0.3)
    expect(points.length).toBeGreaterThan(8)
  })

  it('cuts each leaf of a double door to its half of the arch', () => {
    const s = door('doubleDoor', 1.6)
    const leaves = openingParts(s, false).filter((part) => part.material === 'leaf')
    expect(leaves).toHaveLength(2)
    const [left, right] = leaves.map(asPoints)
    expect(Math.max(...left.map((p) => p.x))).toBeLessThan(0)
    expect(Math.min(...right.map((p) => p.x))).toBeGreaterThan(0)
    // Mirror images: each is the arch clipped to its half.
    expect(Math.max(...left.map((p) => p.z))).toBeCloseTo(Math.max(...right.map((p) => p.z)), 9)
  })
})

describe('a rect opening', () => {
  it('is boxes only, as before v16', () => {
    for (const fill of ['glass', 'door', 'doubleDoor'] as const) {
      expect(openingParts(spec({ fill, width: 1.6 }), false).some((part) => part.outline)).toBe(false)
    }
  })
})

describe('a door on a curved wall', () => {
  /** a 6 m chord bent to a radius of 4 m */
  const wall: Wall = {
    id: 'w',
    levelId: 'ground',
    a: { x: 0, z: 0 },
    b: { x: 6, z: 0 },
    bulge: 4 - Math.sqrt(7),
    finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
  }
  const { center, radius } = arcOf(wall)!
  const offset = arcLength(wall) / 2
  const door: Opening = {
    id: 'd',
    wallId: 'w',
    offset,
    flip: false,
    frame: { kind: 'painted', color: '#ffffff' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...spec({ fill: 'door', width: 0.9, height: 2.1 }),
  }
  const points = (positions: number[]) => Array.from({ length: positions.length / 3 }, (_, i) => ({ x: positions[3 * i], z: positions[3 * i + 2] }))

  for (const shape of ['rect', 'arch'] as const) {
    it(`bends a ${shape} leaf along the arc, within its depth of the wall's radius`, () => {
      const shaped = shape === 'arch' ? { ...door, shape, rise: 0.45 } : door
      const site = openingSite(wall, shaped)
      const parts = bentOpeningParts(wall, shaped, offset, site, shaped.flip)
      const leaf = parts.find((part) => part.material === 'leaf')!
      const reach = Math.abs(site.leafZ.left) + 0.02 + 0.001
      const at = points(leaf.positions)
      for (const p of at) expect(Math.abs(Math.hypot(p.x - center.x, p.z - center.z) - radius)).toBeLessThanOrEqual(reach)
      // Bent, not one flat chord: it runs through more than its two ends along the wall.
      expect(new Set(at.map((p) => closestAlong(wall, p).toFixed(4))).size).toBeGreaterThan(2)
    })
  }

  it('meets the wall pieces beside it with no gap', () => {
    const prisms = wallPrisms(wall, [door], 3, [0, 0])
    const frame = bentOpeningParts(wall, door, offset, openingSite(wall, door)).filter((part) => part.material === 'frame')
    const along = frame.flatMap((part) => points(part.positions).map((p) => closestAlong(wall, p)))
    // The full-height pieces either side of the hole.
    const edges = prisms.filter((prism) => prism.bottom === 0 && prism.top === 3).flatMap((prism) => prism.corners.map((c) => c.s ?? 0))
    const [start, end] = [offset - door.width / 2, offset + door.width / 2]
    expect(Math.min(...along)).toBeCloseTo(start, 3)
    expect(Math.max(...along)).toBeCloseTo(end, 3)
    // The pieces beside the hole end at its edges, where the frame's jambs stand.
    expect(Math.max(...edges.filter((s) => s < offset))).toBeCloseTo(start, 9)
    expect(Math.min(...edges.filter((s) => s > offset))).toBeCloseTo(end, 9)
  })
})
