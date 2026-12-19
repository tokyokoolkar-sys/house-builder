import type { BufferGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { WALL_THICKNESS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { Column, HouseDoc, Vec2, Wall } from '../../core/types'
import { edgeSupports } from './edgeSupports'
import { flatRoofGeometry } from './roofGeometry'

const at = (x: number, z: number): Vec2 => ({ x, z })
const half = WALL_THICKNESS / 2
/** per edge, to a nanometre (a free end's face is worked out from its corner) */
const close = (values: number[]) => values.map((v) => expect.closeTo(v, 9))

function house(walls: [Vec2, Vec2, number?][], columns: [Vec2, number][] = []): HouseDoc {
  const doc = emptyDoc()
  const level = doc.levels[0].id
  walls.forEach(([a, b, bulge = 0], i) => {
    doc.walls[`w${i}`] = { id: `w${i}`, levelId: level, a, b, bulge } as Wall
  })
  columns.forEach(([p, width], i) => {
    doc.columns[`c${i}`] = { id: `c${i}`, levelId: level, at: p, section: 'square', width, height: 3 } as Column
  })
  return doc
}

const roofOn = (doc: HouseDoc, nodes: Vec2[], bulges = nodes.map(() => 0)) => ({ levelId: doc.levels[0].id, nodes, bulges })

function extent(geometry: BufferGeometry, axis: 'x' | 'z') {
  geometry.computeBoundingBox()
  const box = geometry.boundingBox!
  return { min: box.min[axis], max: box.max[axis] }
}

describe('edgeSupports', () => {
  // A 1 m strip between two short walls, open along x = 0 and walled along x = 1.
  const strip = [at(1, 0), at(0, 0), at(0, 8), at(1, 8)]

  it('is a wall face where a wall stands under the edge, and the drawn line where nothing does', () => {
    const doc = house([[at(1, 0), at(0, 0)], [at(0, 8), at(1, 8)], [at(1, 8), at(1, 0)]])
    // v42 (F2b): x = 0 has no wall, but its corners are the free ends of the walls along z = 0 and z = 8, which reach
    // half a wall past them (F6): it reaches their end faces.
    expect(edgeSupports(doc, roofOn(doc, strip))).toEqual(close([half, half, half, half]))
    const open = house([[at(1, 8), at(1, 0)]])
    expect(edgeSupports(open, roofOn(open, strip))).toEqual(close([half, 0, half, half]))
  })

  it('counts a wall drawn the other way, or in pieces, when it stands along more than its thickness', () => {
    const doc = house([[at(1, 3), at(1, 8)], [at(0, 0), at(0, 3)]])
    const supports = edgeSupports(doc, roofOn(doc, strip))
    // x = 1 is walled for 5 of its 8 m; x = 0 for 3 m, under half the edge, which now counts too (was 0).
    expect(supports[3]).toBe(half)
    expect(supports[1]).toBe(half)
  })

  it('is the widest column face when columns alone hold the edge up', () => {
    const doc = house([], [[at(0, 4), 0.1], [at(0, 8), 0.3], [at(0.5, 4), 0.6]])
    expect(edgeSupports(doc, roofOn(doc, strip))[1]).toBeCloseTo(0.15)
  })

  it('takes a curved edge as held only by a wall on the same arc', () => {
    const square = [at(0, 0), at(4, 0), at(4, 4), at(0, 4)]
    const bulges = [0.5, 0, 0, 0]
    const same = house([[at(4, 0), at(0, 0), -0.5]])
    const flat = house([[at(0, 0), at(4, 0)]])
    expect(edgeSupports(same, roofOn(same, square, bulges))[0]).toBe(half)
    expect(edgeSupports(flat, roofOn(flat, square, bulges))[0]).toBe(0)
  })

  it('holds an edge up with a wall under less than half of it, if the wall is longer than its thickness', () => {
    const square = [at(0, 0), at(6, 0), at(6, 6), at(0, 6)]
    const three = house([[at(0, 0), at(3, 0)]])
    const short = house([[at(0, 0), at(0.5, 0)]])
    expect(edgeSupports(three, roofOn(three, square))[0]).toBe(half)
    expect(edgeSupports(short, roofOn(short, square))[0]).toBe(half)
  })

  it('does not hold an edge up with a wall that only ends on its line, but reaches that end\'s face (v42 F2b)', () => {
    const square = [at(0, 0), at(4, 0), at(4, 4), at(0, 4)]
    const doc = house([[at(2, 0), at(2, 3)]])
    // The wall stands under the roof and ends on z = 0; its free end reaches half a wall past it (F6).
    expect(edgeSupports(doc, roofOn(doc, square))[0]).toBeCloseTo(half, 9)
    const outside = house([[at(2, 0), at(2, -3)]])
    expect(edgeSupports(outside, roofOn(outside, square))[0]).toBe(0)
    // Running away at a slant (reviewer): one corner of its end face pokes past the edge, but its body is outside.
    const r = (20 * Math.PI) / 180
    const slanted = house([[at(2, 0), at(2 + 3 * Math.cos(r), -3 * Math.sin(r))]])
    expect(edgeSupports(slanted, roofOn(slanted, square))[0]).toBe(0)
  })

  it('is flush with the walls of a U-shaped house where it steps in', () => {
    const doc = house([[at(0, 0), at(2, 0)], [at(2, 0), at(2, 1)], [at(2, 1), at(6, 1)], [at(6, 1), at(6, 4)], [at(0, 4), at(0, 0)]])
    const rect = [at(0, 0), at(6, 0), at(6, 4), at(0, 4)]
    // z = 0 is walled for 2 m (was 0); x = 6 and x = 0 as before; z = 4 has no wall, but both its corners are free
    // wall ends (v42 F2b).
    expect(edgeSupports(doc, roofOn(doc, rect))).toEqual(close([half, half, half, half]))
  })

  it('still takes a wall below a terrace edge when the wall above covers less than half of it', () => {
    const doc = house([[at(1, 8), at(1, 0)]])
    doc.levels.push({ id: 'up', height: 3 })
    doc.walls.up = { id: 'up', levelId: 'up', a: at(1, 8), b: at(1, 5), bulge: 0 } as Wall
    expect(edgeSupports(doc, roofOn(doc, strip))[3]).toBe(half)
  })

  it('takes a thickened curved wall by its outward face, 0.075 not the farther 0.225', () => {
    const square = [at(0, 0), at(4, 0), at(4, 4), at(0, 4)]
    const bulges = [0.5, 0, 0, 0]
    const doc = house([[at(4, 0), at(0, 0), -0.5]])
    // 0.3 m thick, moved 0.075 m to the inside: its outer face is 0.075 out, its inner face 0.225 in.
    Object.assign(doc.walls.w0, { thickness: 0.3, offset: 0.075 })
    expect(edgeSupports(doc, roofOn(doc, square, bulges))[0]).toBeCloseTo(half, 6)
  })

  it('stops a terrace edge inside a wall of the level above standing on it, even over a wall below', () => {
    const doc = house([[at(1, 8), at(1, 0)], [at(1, 0), at(0, 0)]])
    doc.levels.push({ id: 'up', height: 3 })
    doc.walls.up = { id: 'up', levelId: 'up', a: at(1, 0), b: at(1, 8), bulge: 0 } as Wall
    // x = 0 and z = 8 each have a free wall end below at a corner (v42 F2b); x = 1 stops inside the wall above.
    expect(edgeSupports(doc, roofOn(doc, strip))).toEqual(close([half, half, half, 0]))
  })

  it('takes a tall wall rising past the roof as holding it up, not standing on it', () => {
    const doc = house([[at(1, 8), at(1, 0)]])
    doc.levels.push({ id: 'up', height: 3 })
    doc.walls.w0.heightTo = 'up'
    expect(edgeSupports(doc, roofOn(doc, strip))[3]).toBe(half)
  })

  it('ignores walls and columns on other levels', () => {
    const doc = house([[at(1, 8), at(1, 0)]], [[at(0, 4), 0.2]])
    doc.levels.push({ id: 'up', height: 3 })
    for (const wall of Object.values(doc.walls)) wall.levelId = 'up'
    for (const column of Object.values(doc.columns)) column.levelId = 'up'
    expect(edgeSupports(doc, roofOn(doc, strip))).toEqual([0, 0, 0, 0])
  })
})

describe('a flat roof at overhang 0', () => {
  it('is flush with the wall faces and stops at the drawn line where nothing holds it up', () => {
    const strip = [at(1, 0), at(0, 0), at(0, 8), at(1, 8)]
    const doc = house([[at(1, 0), at(0, 0)], [at(0, 8), at(1, 8)], [at(1, 8), at(1, 0)]])
    const roof = flatRoofGeometry(strip, { overhangs: [0, 0, 0, 0], supports: edgeSupports(doc, roofOn(doc, strip)) })
    // v42 (F2b): the open edge at x = 0 reaches the free wall ends' faces at its corners.
    expect(extent(roof, 'x').min).toBeCloseTo(-half, 5)
    const open = house([[at(1, 8), at(1, 0)]])
    const lone = flatRoofGeometry(strip, { overhangs: [0, 0, 0, 0], supports: edgeSupports(open, roofOn(open, strip)) })
    expect(extent(lone, 'x').min).toBeCloseTo(0, 5)
    expect(extent(roof, 'x').max).toBeCloseTo(1 + half, 5)
    expect(extent(roof, 'z').min).toBeCloseTo(-half, 5)
    expect(extent(roof, 'z').max).toBeCloseTo(8 + half, 5)
  })
})
