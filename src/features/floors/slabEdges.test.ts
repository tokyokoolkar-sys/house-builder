// v5 integration: where an upper slab stops along tall walls, and where a void along a wall below reaches.
import { describe, expect, it } from 'vitest'
import { WALL_THICKNESS } from '../../core/constants'
import { signedArea } from '../../core/geometry'
import { openingTopFor } from '../openings/limit'
import { addWall, at, house, rect } from '../voids/testDocs'
import { SLAB_PROUD, slabCovers, slabHoles, slabOutline } from './slab'

const HALF = WALL_THICKNESS / 2
const ROOM = rect(-3, -2, 3, 2)

describe('the slab along a tall wall', () => {
  it('stops a hair inside the inner face of a tall wall rising through, and reaches the outer face elsewhere', () => {
    const tall = { ...house().walls['ground-1'], heightTo: 'l1' } // x = 3, from z -2 to 2
    const outline = slabOutline(ROOM, [tall])
    expect(Math.max(...outline.map((p) => p.x))).toBeCloseTo(3 - HALF + SLAB_PROUD)
    expect(Math.min(...outline.map((p) => p.x))).toBeCloseTo(-3 - HALF - SLAB_PROUD)
    expect(Math.max(...outline.map((p) => p.z))).toBeCloseTo(2 + HALF + SLAB_PROUD)
    expect(Math.abs(signedArea(outline))).toBeCloseTo((6 + 2 * SLAB_PROUD) * (4 + 2 * HALF + 2 * SLAB_PROUD))
  })

  it('steps square where a tall wall and a plain one meet on one line', () => {
    // The north side is split at x = 0: tall from -3 to 0, plain from 0 to 3.
    const room = [at(-3, -2), at(3, -2), at(3, 2), at(0, 2), at(-3, 2)]
    const tall = {
      ...house().walls['ground-2'],
      a: at(0, 2),
      b: at(-3, 2),
      heightTo: 'l1',
    }
    const outline = slabOutline(room, [tall])
    const inner = 2 - HALF + SLAB_PROUD
    const outer = 2 + HALF + SLAB_PROUD
    expect(outline).toContainEqual({
      x: expect.closeTo(0),
      z: expect.closeTo(outer),
    })
    expect(outline).toContainEqual({
      x: expect.closeTo(0),
      z: expect.closeTo(inner),
    })
    // Nothing of the slab reaches into the tall wall's stretch.
    for (const p of outline) if (p.x < -1e-9) expect(p.z).toBeLessThanOrEqual(inner + 1e-9)
  })

  it('leaves the slab off the wall centre of a tall wall, so a window on it reaches its own top', () => {
    const doc = house()
    doc.walls['ground-1'].heightTo = 'l1'
    expect(slabCovers(doc, 'l1', at(3, 0))).toBe(false)
    expect(slabCovers(doc, 'l1', at(2.9, 0))).toBe(true)
  })
})

describe('a void along a wall below', () => {
  it("reaches that wall's far face, and only along walls", () => {
    const doc = house()
    doc.voids.v = {
      id: 'v',
      levelId: 'l1',
      nodes: rect(0, -2, 3, 2),
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    const [hole] = slabHoles(doc, 'l1')
    const xs = hole.map((p) => p.x)
    const zs = hole.map((p) => p.z)
    expect(Math.min(...xs)).toBeCloseTo(0) // the open edge stays put
    expect(Math.max(...xs)).toBeCloseTo(3 + HALF + SLAB_PROUD)
    expect(Math.max(...zs)).toBeCloseTo(2 + HALF + SLAB_PROUD)
  })

  it('gives every opening on that wall the same limit, the full wall top', () => {
    const doc = house()
    doc.voids.v = {
      id: 'v',
      levelId: 'l1',
      nodes: rect(0, -2, 3, 2),
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    const wall = doc.walls['ground-1'] // x = 3, from z -2 to 2
    const limits = [0.4, 1, 2, 3, 3.6].map((offset) => openingTopFor(doc, wall, offset))
    expect(limits).toEqual([3, 3, 3, 3, 3])
  })

  it('leaves a void that only crosses a wall as drawn', () => {
    const doc = addWall(house(), 'mid', 'ground', at(0, -2), at(0, 2))
    doc.voids.v = {
      id: 'v',
      levelId: 'l1',
      nodes: rect(-1, -1, 1, 1),
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    expect(slabHoles(doc, 'l1')[0]).toEqual(rect(-1, -1, 1, 1))
  })
})

describe('slab corners that must not spike (review of v5 integration)', () => {
  const far = (ring: readonly { x: number; z: number }[]) =>
    Math.max(...ring.map((p) => Math.max(Math.abs(p.x), Math.abs(p.z))))

  it('steps where a plain edge bends 1° into a tall one', () => {
    const tall = {
      ...house().walls['ground-2'],
      a: at(0, 2),
      b: at(-3, 2),
      heightTo: 'l1',
    }
    const outline = slabOutline([at(-3, -2), at(3, -2), at(3, 2.05), at(0, 2), at(-3, 2)], [tall])
    expect(far(outline)).toBeLessThan(3.2)
    // The step itself sits at x = 0 (a millimetre off, the bend's tilt); past it the slab keeps clear.
    for (const p of outline) if (p.x < -0.01) expect(p.z).toBeLessThanOrEqual(2 - HALF + SLAB_PROUD + 1e-9)
  })

  it('keeps a void hole within a wall of its nodes when one edge bends off the wall below', () => {
    const doc = house()
    doc.voids.v = {
      id: 'v',
      levelId: 'l1',
      nodes: [at(0, -2), at(3, -2), at(3, 0), at(3.05, 1.9), at(0, 1.9)],
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    const [hole] = slabHoles(doc, 'l1')
    expect(Math.max(...hole.map((p) => p.z))).toBeLessThanOrEqual(1.9 + 1e-9)
    expect(Math.max(...hole.map((p) => p.x))).toBeLessThan(3.2)
  })

  it("pushes a void edge along a wall below that is split at the edge's middle", () => {
    const doc = house()
    delete doc.walls['ground-1']
    addWall(doc, 'e1', 'ground', at(3, -2), at(3, 0))
    addWall(doc, 'e2', 'ground', at(3, 0), at(3, 2))
    addWall(doc, 'in', 'ground', at(3, 0), at(0, 0))
    doc.voids.v = {
      id: 'v',
      levelId: 'l1',
      nodes: rect(0, -2, 3, 2),
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    expect(Math.max(...slabHoles(doc, 'l1')[0].map((p) => p.x))).toBeCloseTo(3 + HALF + SLAB_PROUD)
    for (const id of ['e1', 'e2']) {
      expect([0.4, 1, 1.6].map((offset) => openingTopFor(doc, doc.walls[id], offset))).toEqual([3, 3, 3])
    }
  })

  it('pushes only the part of a void edge that runs along a wall below', () => {
    const doc = house()
    // East edge from z = -2 to 3.5, past the room's wall that ends at z = 2.
    doc.voids.v = {
      id: 'v',
      levelId: 'l1',
      nodes: [at(0, -2), at(3, -2), at(3, 3.5), at(0, 3.5)],
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    const [hole] = slabHoles(doc, 'l1')
    expect(hole).toContainEqual({
      x: expect.closeTo(3 + HALF + SLAB_PROUD),
      z: expect.closeTo(2),
    })
    expect(hole).toContainEqual({ x: expect.closeTo(3), z: expect.closeTo(2) })
    expect(hole).toContainEqual({
      x: expect.closeTo(3),
      z: expect.closeTo(3.5),
    })
  })
})
