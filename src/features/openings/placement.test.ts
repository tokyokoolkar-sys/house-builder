import { Ray, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Opening, OpeningKind, Wall } from '../../core/types'
import { alongOf, isValidPlacement, offsetUnderRay, rotationOf, snapOffset, spanOf } from './placement'

// Hand-built documents: this folder's tests do not reach into the walls folder's test helpers.
const eastWall = (length: number): Wall => ({
  id: 'w',
  a: { x: 0, z: 0 },
  b: { x: length, z: 0 },
  bulge: 0,
  paint: { left: 'chalk', right: 'chalk' },
})

function docWith(length: number, openings: [id: string, kind: OpeningKind, offset: number][] = []): HouseDoc {
  const doc = emptyDoc()
  doc.walls.w = eastWall(length)
  for (const [id, kind, offset] of openings) {
    const opening: Opening = { id, wallId: 'w', kind, offset, flip: false }
    doc.openings[id] = opening
  }
  return doc
}

const valid = (doc: HouseDoc, kind: OpeningKind, offset: number, ignoreId?: string) =>
  isValidPlacement(doc, 'w', kind, offset, ignoreId)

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
    expect(spanOf('door', 2)).toEqual({ start: 1.55, end: 2.45 })
  })
})

describe('isValidPlacement', () => {
  it('accepts a centred door on a 4 m wall', () => {
    expect(valid(docWith(4), 'door', 2)).toBe(true)
  })

  it('accepts a span that touches the 0.15 m end margin', () => {
    // 0.9 m door, centre at 0.6: the span starts exactly at 0.15.
    expect(valid(docWith(4), 'door', 0.6)).toBe(true)
  })

  it('rejects a span that comes within 0.1 m of the wall end', () => {
    // centre at 0.55: the span starts at 0.1.
    expect(valid(docWith(4), 'door', 0.55)).toBe(false)
  })

  it('rejects a span that overlaps another opening', () => {
    expect(valid(docWith(4, [['d', 'door', 2]]), 'windowSmall', 2.3)).toBe(false)
  })

  it('accepts a span that touches a neighbour', () => {
    // The door at 2 spans [1.55, 2.45]; a 0.8 m window centred on 2.85 spans [2.45, 3.25].
    expect(valid(docWith(4, [['d', 'door', 2]]), 'windowSmall', 2.85)).toBe(true)
  })

  it('rejects a double door on a 1.8 m wall', () => {
    expect(valid(docWith(1.8), 'doubleDoor', 0.9)).toBe(false)
  })

  it('ignores the opening being moved', () => {
    const doc = docWith(4, [['d', 'door', 2]])
    expect(valid(doc, 'door', 2.1)).toBe(false)
    expect(valid(doc, 'door', 2.1, 'd')).toBe(true)
  })

  it('rejects a wall that is not in the document', () => {
    expect(isValidPlacement(docWith(4), 'missing', 'door', 2)).toBe(false)
  })
})

describe('alongOf', () => {
  it('measures from wall.a along the wall, unclamped', () => {
    expect(alongOf(eastWall(4), { x: 2.5, z: 3 })).toBe(2.5)
    expect(alongOf(eastWall(4), { x: -1, z: 0 })).toBe(-1)
  })
})

describe('offsetUnderRay', () => {
  it('reads the snapped offset where a ray crosses the wall plane', () => {
    // The wall lies on z = 0; a ray from z = -2 travelling +z crosses it at x = 1.1.
    const ray = new Ray(new Vector3(1.1, 1.5, -2), new Vector3(0, 0, 1))
    expect(offsetUnderRay(eastWall(4), ray)).toBe(1.0)
  })

  it('is null for a ray parallel to the wall plane', () => {
    const ray = new Ray(new Vector3(1, 1, -2), new Vector3(1, 0, 0))
    expect(offsetUnderRay(eastWall(4), ray)).toBeNull()
  })
})

describe('rotationOf', () => {
  it('turns local +x along the wall, for a wall running along +z', () => {
    const south: Wall = { ...eastWall(3), a: { x: 0, z: 0 }, b: { x: 0, z: 3 } }
    const along = new Vector3(1, 0, 0).applyAxisAngle(new Vector3(0, 1, 0), rotationOf(south))
    expect(along.x).toBeCloseTo(0)
    expect(along.z).toBeCloseTo(1)
  })
})
