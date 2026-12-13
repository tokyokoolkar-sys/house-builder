import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Vec2, Wall } from '../../core/types'
import { referenceHouses } from '../../dev/referenceHouses'
import { inWallBody, snapInHouse } from './draft'

const at = (x: number, z: number): Vec2 => ({ x, z })
const SNAP = { radius: 0.1, y: 0 }

/** A plain wall (0.15 m, centred on its line) from a to b on the ground level. */
function wall(id: string, a: Vec2, b: Vec2, extra: Partial<Wall> = {}): Wall {
  return {
    id,
    levelId: 'ground',
    a,
    b,
    bulge: 0,
    finish: {
      left: { kind: 'plaster', color: 'chalk' },
      right: { kind: 'plaster', color: 'chalk' },
    },
    ...extra,
  }
}

/** A 4 m by 3 m rectangle of plain walls: the bottom wall lies on z = 0, from x 0 to x 4. */
function rectangle(): HouseDoc {
  const doc = emptyDoc()
  doc.walls.south = wall('south', at(0, 0), at(4, 0))
  doc.walls.east = wall('east', at(4, 0), at(4, 3))
  doc.walls.north = wall('north', at(4, 3), at(0, 3))
  doc.walls.west = wall('west', at(0, 3), at(0, 0))
  return doc
}

describe('roof points catch a wall\'s centre line inside its body (SPEC roof case 3)', () => {
  it('a point just inside the south wall catches its centre line, then the grid along it', () => {
    const point = snapInHouse(at(1.6, -0.03), rectangle(), 'ground', SNAP)
    expect(point.z).toBeCloseTo(0, 9)
    expect(point.x).toBeCloseTo(1.5, 9)
  })

  it('a wider reach still catches the centre line, not the face 7.5 cm off it', () => {
    const point = snapInHouse(at(1.6, 0.03), rectangle(), 'ground', { radius: 0.3, y: 0 })
    expect(point.z).toBeCloseTo(0, 9)
  })

  it('the middle of the south wall is a midpoint, which wins over the line', () => {
    expect(snapInHouse(at(2, -0.03), rectangle(), 'ground', SNAP)).toEqual(at(2, 0))
    expect(snapInHouse(at(2, 0.03), rectangle(), 'ground', SNAP)).toEqual(at(2, 0))
  })

  it('a point outside the wall body keeps the grid, as before', () => {
    expect(snapInHouse(at(1.6, -0.2), rectangle(), 'ground', SNAP)).toEqual(at(1.5, 0))
  })

  it('a point just outside the outer face still catches that face', () => {
    expect(snapInHouse(at(1.6, -0.09), rectangle(), 'ground', SNAP)).toEqual(at(1.5, -0.075))
  })

  it('a wall grown to one side: a point inside its body catches the centre line', () => {
    // Faces 0.075 out (towards -z) and 0.225 in (towards +z): the body runs from z -0.075 to 0.225.
    const doc = emptyDoc()
    doc.walls.grown = wall('grown', at(0, 0), at(4, 0), { thickness: 0.3, offset: -0.075 })
    expect(snapInHouse(at(1.6, 0.15), doc, 'ground', { radius: 0.3, y: 0 }).z).toBeCloseTo(0, 9)
    // Just past its inner face (z 0.25) the face catches instead.
    expect(snapInHouse(at(1.6, 0.25), doc, 'ground', { radius: 0.3, y: 0 }).z).toBeCloseTo(0.225, 9)
  })

  it('a drag (exclude set) catches the same centre line', () => {
    const point = snapInHouse(at(1.6, -0.03), rectangle(), 'ground', { radius: 0.1, y: 0, exclude: new Set(['north']) })
    expect(point.z).toBeCloseTo(0, 9)
  })

  it('the porch roof of the cottage still catches the front wall\'s outer face from outside', () => {
    const doc = referenceHouses().cottage
    const front = Object.values(doc.walls).find((w) => w.levelId === 'ground' && w.a.z === 3 && w.b.z === 3 && Math.min(w.a.x, w.b.x) === -4 && Math.max(w.a.x, w.b.x) === 1)
    expect(front).toBeDefined()
    expect(inWallBody(at(-2, 3.1), front!)).toBe(false)
    expect(snapInHouse(at(-2, 3.1), doc, 'ground', { radius: 0.3, y: 0 }).z).toBeCloseTo(3.075, 9)
  })
})

describe('inWallBody', () => {
  it('holds points between the faces and within the wall\'s span only', () => {
    const w = wall('w', at(0, 0), at(4, 0))
    expect(inWallBody(at(2, 0.07), w)).toBe(true)
    expect(inWallBody(at(2, 0.08), w)).toBe(false)
    expect(inWallBody(at(-0.01, 0), w)).toBe(false)
    expect(inWallBody(at(4.01, 0), w)).toBe(false)
  })

  it('has no body for a curved wall', () => {
    expect(inWallBody(at(2, 0), wall('c', at(0, 0), at(4, 0), { bulge: 1 }))).toBe(false)
  })
})
