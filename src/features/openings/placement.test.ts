import { Ray, Vector3 } from 'three'
import { OPENING_PRESETS, WALL_THICKNESS } from '../../core/constants'
import { FRAME_DEPTH } from './openingModel'
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Opening, OpeningPreset, Wall } from '../../core/types'
import { openingPlacement, wallClosestAlong, wallLength, wallPointAt } from '../walls'
import { centreHeight, ghostDepth, offsetAtPoint, offsetUnderRay, snapOffset, spanOf, specProblem } from './placement'

// Hand-built documents: this folder's tests do not reach into the walls folder's test helpers.
const eastWall = (length: number): Wall => ({
  id: 'w', levelId: 'ground',
  a: { x: 0, z: 0 },
  b: { x: length, z: 0 },
  bulge: 0,
  finish: {
    left: { kind: 'plaster', color: 'chalk' },
    right: { kind: 'plaster', color: 'chalk' },
  },
})

// A circular arc of the given radius over a chord of the given length, bowing to the chord's left (toward -z for a wall along +x).
const arcWall = (chord: number, radius: number): Wall => ({
  ...eastWall(chord),
  bulge: radius - Math.sqrt(radius * radius - (chord / 2) * (chord / 2)),
})

function docWith(length: number, openings: [id: string, kind: OpeningPreset, offset: number][] = []): HouseDoc {
  const doc = emptyDoc()
  doc.walls.w = eastWall(length)
  for (const [id, kind, offset] of openings) {
    const opening: Opening = {
      id,
      wallId: 'w',
      offset,
      flip: false,
      frame: { kind: 'painted', color: '#f6f1e7' },
      leaf: { kind: 'wood', color: '#b98a5e' },
      ...structuredClone(OPENING_PRESETS[kind]),
    }
    doc.openings[id] = opening
  }
  return doc
}

const valid = (doc: HouseDoc, kind: OpeningPreset, offset: number, ignoreId?: string) =>
  specProblem(doc, 'w', OPENING_PRESETS[kind], offset, ignoreId) === null

describe('snapOffset', () => {
  it('rounds to the 0.25 m step', () => {
    expect(snapOffset(1.1, 4)).toBe(1.0)
    expect(snapOffset(1.13, 4)).toBe(1.25)
    expect(snapOffset(1.375, 4)).toBe(1.5)
  })

  it('keeps the centre on the wall', () => {
    expect(snapOffset(-0.3, 4)).toBe(0)
    expect(snapOffset(4.6, 4)).toBe(4)
  })
})

describe('spanOf', () => {
  it('is the opening width centred on the offset', () => {
    expect(spanOf(OPENING_PRESETS.door.width, 2)).toEqual({
      start: 1.55,
      end: 2.45,
    })
  })
})

describe('where a preset may sit', () => {
  it('accepts a centred door on a 4 m wall', () => {
    expect(valid(docWith(4), 'door', 2)).toBe(true)
  })

  it('accepts a span that touches the 0.15 m end margin', () => {
    // 0.9 m door, centre at 0.6: the span starts exactly at 0.15.
    expect(valid(docWith(4), 'door', 0.6)).toBe(true)
  })

  it('rejects a span that comes within 0.1 m of the wall end', () => {
    // centre at 0.5: the span starts at 0.05.
    expect(valid(docWith(4), 'door', 0.5)).toBe(false)
  })

  it('accepts a span exactly 0.1 m from the wall end', () => {
    // centre at 0.55: the span starts at 0.1.
    expect(valid(docWith(4), 'door', 0.55)).toBe(true)
  })

  it('rejects a span that overlaps another opening', () => {
    expect(valid(docWith(4, [['d', 'door', 2]]), 'windowSmall', 2.3)).toBe(false)
  })

  it('accepts a span that touches a neighbour', () => {
    // The door at 2 spans [1.55, 2.45]; a 0.8 m window centred on 2.85 spans [2.45, 3.25].
    expect(valid(docWith(4, [['d', 'door', 2]]), 'windowSmall', 2.85)).toBe(true)
  })

  it('rejects a double door on a 1.7 m wall', () => {
    expect(valid(docWith(1.7), 'doubleDoor', 0.85)).toBe(false)
  })

  it('ignores the opening being moved', () => {
    const doc = docWith(4, [['d', 'door', 2]])
    expect(valid(doc, 'door', 2.1)).toBe(false)
    expect(valid(doc, 'door', 2.1, 'd')).toBe(true)
  })

  it('rejects a wall that is not in the document', () => {
    expect(specProblem(docWith(4), 'missing', OPENING_PRESETS.door, 2)).not.toBeNull()
  })

  it('accepts a door on a gentle arc, where the curve bows less than 5 cm across the opening', () => {
    // Radius 10 m: a 0.9 m door bows about 1 cm from its chord.
    const doc = docWith(4)
    doc.walls.w = arcWall(4, 10)
    expect(valid(doc, 'door', wallLength(doc.walls.w) / 2)).toBe(true)
  })

  it('takes a double door on a tight arc, which it bends along (SPEC v16 rule 7)', () => {
    // Radius 2 m: a 1.6 m double door would bow about 16 cm from a flat chord; it follows the arc instead.
    const doc = docWith(3)
    doc.walls.w = arcWall(3, 2)
    expect(valid(doc, 'doubleDoor', wallLength(doc.walls.w) / 2)).toBe(true)
  })

  it('measures the end margin along the arc, not the chord', () => {
    // Half circle of radius 3 m: arc length 3π ≈ 9.42 m, chord 6 m. At 7 m along the arc the door
    // is 2.4 m short of the far end: fine on the arc, but past the chord's 5.85 m limit.
    const doc = docWith(6)
    doc.walls.w = arcWall(6, 3)
    expect(valid(doc, 'door', 7)).toBe(true)
    expect(valid(doc, 'door', 9.2)).toBe(false)
  })
})

describe('arc offsets', () => {
  it('measure from wall.a along the arc: a door at the midpoint of a half circle sits at πr/2', () => {
    const radius = 3
    const doc = docWith(2 * radius)
    doc.walls.w = arcWall(2 * radius, radius)
    expect(wallLength(doc.walls.w)).toBeCloseTo(Math.PI * radius)
    expect(valid(doc, 'door', (Math.PI * radius) / 2)).toBe(true)
  })

  it('places the opening centre at the chord midpoint of its arc span', () => {
    const doc = docWith(6)
    const wall = arcWall(6, 3)
    doc.walls.w = wall
    const { center, rotationY } = openingPlacement(wall, Math.PI * 1.5, 0.9)
    const from = wallPointAt(wall, Math.PI * 1.5 - 0.45)
    const to = wallPointAt(wall, Math.PI * 1.5 + 0.45)
    expect(center.x).toBeCloseTo((from.x + to.x) / 2)
    expect(center.z).toBeCloseTo((from.z + to.z) / 2)
    // local +x lies along the chord from `from` to `to`.
    expect(Math.cos(rotationY)).toBeCloseTo((to.x - from.x) / Math.hypot(to.x - from.x, to.z - from.z))
    expect(-Math.sin(rotationY)).toBeCloseTo((to.z - from.z) / Math.hypot(to.x - from.x, to.z - from.z))
  })
})

describe('offsetAtPoint', () => {
  it('snaps the closest point on the wall, measured along the arc', () => {
    // Half circle of radius 3, bulging toward -z: its apex is at (3, -3), arc length 3π/2 from a.
    const wall = arcWall(6, 3)
    expect(wallClosestAlong(wall, { x: 3, z: -3 })).toBeCloseTo((3 * Math.PI) / 2)
    expect(offsetAtPoint(wall, { x: 3, z: -3 })).toBe(4.75)
  })

  it('clamps a point beyond the end of the wall', () => {
    expect(offsetAtPoint(eastWall(4), { x: 9, z: 0 })).toBe(4)
  })
})

describe('offsetUnderRay', () => {
  it('reads the snapped offset where a ray crosses the centre-height plane', () => {
    // Dropped from above at x = 1.1 onto the plane at height 1.5: the point lands at z = -2, the offset snaps from 1.1 to 1.0.
    const ray = new Ray(new Vector3(1.1, 5, -2), new Vector3(0, -1, 0))
    expect(offsetUnderRay(eastWall(4), ray, 1.5)).toBe(1.0)
  })

  it('reads the offset on a curved wall from the point where the ray lands', () => {
    // The apex of a half circle of radius 3 is at (3, -3): the snapped arc offset is 4.75.
    const wall = arcWall(6, 3)
    const ray = new Ray(new Vector3(3, 5, -3), new Vector3(0, -1, 0))
    expect(offsetUnderRay(wall, ray, 1.5)).toBe(4.75)
  })

  it('is null for a ray parallel to the centre-height plane', () => {
    const ray = new Ray(new Vector3(1, 1, -2), new Vector3(1, 0, 0))
    expect(offsetUnderRay(eastWall(4), ray, 1.5)).toBeNull()
  })
})

describe('centreHeight', () => {
  it('is the sill plus half the height', () => {
    expect(centreHeight(OPENING_PRESETS.door)).toBeCloseTo(1.05)
    expect(centreHeight(OPENING_PRESETS.windowSmall)).toBeCloseTo(1.6)
  })
})

describe('ghostDepth', () => {
  it('is the frame depth on a straight wall', () => {
    expect(ghostDepth(eastWall(6), 3, 0.9)).toBeCloseTo(FRAME_DEPTH)
  })

  it('grows by twice the bow on a curve, so the box covers both wall faces', () => {
    const wall = arcWall(5, 2.5) // a half circle of radius 2.5
    const width = 1.6
    const bow = 2.5 * (1 - Math.cos(width / 2 / 2.5))
    const offset = wallLength(wall) / 2
    expect(ghostDepth(wall, offset, width)).toBeCloseTo(FRAME_DEPTH + 2 * bow)
    // Every point of the wall's middle line under the opening lies inside the box, with the wall's half thickness to spare.
    const { center, rotationY } = openingPlacement(wall, offset, width)
    const half = ghostDepth(wall, offset, width) / 2
    for (let t = -width / 2; t <= width / 2; t += 0.1) {
      const p = wallPointAt(wall, offset + t)
      // the box's local z: across the chord
      const across = (p.x - center.x) * Math.sin(rotationY) + (p.z - center.z) * Math.cos(rotationY)
      expect(Math.abs(across) + WALL_THICKNESS / 2).toBeLessThanOrEqual(half + 1e-9)
    }
  })
})
