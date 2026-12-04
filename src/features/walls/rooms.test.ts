import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { signedArea } from '../../core/geometry'
import type { HouseDoc } from '../../core/types'
import { insertWalls } from './graph'
import { roomSegments, wallSegments } from './drawing'
import { computeRooms } from './rooms'
import { at, docWith, type Ends } from './testDocs'

type Draw = ['room' | 'wall', ...Ends]

/** Builds a doc the way the tools do. */
function draw(...steps: Draw[]): HouseDoc {
  return steps.reduce((doc, [kind, x1, z1, x2, z2]) => {
    const segments = kind === 'room' ? roomSegments : wallSegments
    const result = insertWalls(doc, segments(at(x1, z1), at(x2, z2)))
    if (!('doc' in result)) throw new Error(JSON.stringify(result))
    return result.doc
  }, emptyDoc())
}

const areas = (doc: HouseDoc) =>
  computeRooms(doc)
    .map((room) => signedArea(room.polygon))
    .sort((a, b) => a - b)

const corners = (doc: HouseDoc, i = 0) => computeRooms(doc)[i].polygon.map(({ x, z }) => `${x},${z}`)

const square: Record<string, Ends> = {
  n: [0, 0, 4, 0],
  e: [4, 0, 4, 4],
  s: [4, 4, 0, 4],
  w: [0, 4, 0, 0],
}

describe('computeRooms', () => {
  it('finds one room in a drawn rectangle, wound with a positive signed area', () => {
    const doc = draw(['room', 0, 0, 4, 3])
    expect(Object.keys(doc.walls)).toHaveLength(4)
    expect(areas(doc)).toEqual([12])
    const [room] = computeRooms(doc)
    expect(room.polygon).toHaveLength(4)
    expect(room.wallIds).toEqual(Object.keys(doc.walls).sort())
    expect(room.id).toBe(room.wallIds.join('|'))
  })

  it('finds two rooms that share a wall', () => {
    const doc = draw(['room', 0, 0, 4, 3], ['room', 4, 0, 8, 3])
    expect(Object.keys(doc.walls)).toHaveLength(7)
    expect(areas(doc)).toEqual([12, 12])
  })

  it('finds both halves of a divided room', () => {
    expect(areas(draw(['room', 0, 0, 4, 4], ['wall', 2, 0, 2, 4]))).toEqual([8, 8])
  })

  it('leaves a spur out of the room and its walls', () => {
    const doc = draw(['room', 0, 0, 4, 4], ['wall', 2, 0, 2, 2])
    expect(areas(doc)).toEqual([16])
    expect(corners(doc)).not.toContain('2,2')
    const spur = Object.values(doc.walls).find((wall) => wall.b.z === 2 || wall.a.z === 2)!
    expect(computeRooms(doc)[0].wallIds).not.toContain(spur.id)
  })

  it('removes a spur that has bends and branches', () => {
    const doc = draw(['room', 0, 0, 6, 6], ['wall', 2, 0, 2, 2], ['wall', 2, 2, 4, 2], ['wall', 2, 2, 1, 2])
    expect(areas(doc)).toEqual([36])
    expect(corners(doc)).toHaveLength(5)
  })

  it('removes a spur the face walk happens to start on', () => {
    // Walls are visited by id, so the walk begins at the spur's free tip.
    const doc = docWith({ a: [2, 2, 2, 0], n: [0, 0, 2, 0], n2: [2, 0, 4, 0], e: square.e, s: square.s, w: square.w })
    const [room] = computeRooms(doc)
    expect(corners(doc)).not.toContain('2,2')
    expect(room.wallIds).toEqual(['e', 'n', 'n2', 's', 'w'])
    expect(signedArea(room.polygon)).toBe(16)
  })

  it('ignores a wall on the outside of a room', () => {
    const doc = draw(['room', 0, 0, 4, 4], ['wall', 4, 2, 6, 2])
    expect(areas(doc)).toEqual([16])
  })

  it('ignores an island wall inside a room', () => {
    expect(areas(draw(['room', 0, 0, 4, 4], ['wall', 1, 2, 3, 2]))).toEqual([16])
  })

  it('keeps a free-standing room inside a room as a room of its own', () => {
    expect(areas(draw(['room', 0, 0, 6, 6], ['room', 2, 2, 4, 4]))).toEqual([4, 36])
  })

  it('finds both rooms that touch at one corner only', () => {
    expect(areas(draw(['room', 0, 0, 2, 2], ['room', 2, 2, 5, 5]))).toEqual([4, 9])
  })

  it('finds all four rooms around a cross', () => {
    const doc = draw(['room', 0, 0, 4, 4], ['wall', 2, 0, 2, 4], ['wall', 0, 2, 4, 2])
    expect(areas(doc)).toEqual([4, 4, 4, 4])
  })

  it('drops a face under half a square metre', () => {
    const doc = docWith({
      n: [0, 0, 0.5, 0],
      e: [0.5, 0, 0.5, 0.5],
      s: [0.5, 0.5, 0, 0.5],
      w: [0, 0.5, 0, 0],
    })
    expect(computeRooms(doc)).toEqual([])
  })

  it('finds no room in three sides of a square', () => {
    const open = { n: square.n, e: square.e, s: square.s }
    expect(computeRooms(docWith(open))).toEqual([])
  })

  it('finds no room in an empty doc', () => {
    expect(computeRooms(emptyDoc())).toEqual([])
  })

  it('splits walls that cross or tee in a hand-built doc', () => {
    // Four long walls that overshoot, and a divider that only touches them.
    const doc = docWith({
      n: [-1, 0, 5, 0],
      s: [-1, 4, 5, 4],
      w: [0, -1, 0, 5],
      e: [4, -1, 4, 5],
      d: [2, 0, 2, 4],
    })
    expect(areas(doc)).toEqual([8, 8])
    expect(computeRooms(doc).map((room) => room.id)).toEqual(['d|e|n|s', 'd|n|s|w'])
  })

  it('does not double a room when walls overlap in a hand-built doc', () => {
    const doc = docWith({ ...square, extra: [1, 0, 3, 0] })
    expect(areas(doc)).toEqual([16])
  })

  it('gives the same rooms whatever order the walls are stored in', () => {
    const walls: Record<string, Ends> = { ...square, d: [2, 0, 2, 4] }
    walls.n = [0, 0, 2, 0]
    walls.s = [2, 4, 0, 4]
    walls.n2 = [2, 0, 4, 0]
    walls.s2 = [4, 4, 2, 4]
    const reversed = Object.fromEntries(Object.entries(walls).reverse())
    const rooms = computeRooms(docWith(walls))
    expect(rooms.map((room) => room.id)).toEqual(['d|e|n2|s2', 'd|n|s|w'])
    expect(computeRooms(docWith(reversed))).toEqual(rooms)
    expect(computeRooms(docWith(walls))).toEqual(rooms)
  })
})
