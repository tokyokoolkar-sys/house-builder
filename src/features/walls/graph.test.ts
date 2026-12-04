import { describe, expect, it } from 'vitest'
import type { HouseDoc } from '../../core/types'
import { insertWalls, type Segment } from './graph'
import { addOpening, at, docWith, type Ends } from './testDocs'

const segment = ([x1, z1, x2, z2]: Ends): Segment => [at(x1, z1), at(x2, z2)]

function insert(doc: HouseDoc, ...segments: Ends[]): HouseDoc {
  const result = insertWalls(doc, segments.map(segment))
  if (!('doc' in result)) throw new Error(`expected a new doc, got ${JSON.stringify(result)}`)
  return result.doc
}

/** Every wall as "x1,z1 x2,z2" in its a→b direction, sorted. */
const shapes = (doc: HouseDoc) =>
  Object.values(doc.walls)
    .map(({ a, b }) => `${a.x},${a.z} ${b.x},${b.z}`)
    .sort()

const wallAt = (doc: HouseDoc, shape: string) =>
  Object.values(doc.walls).find(({ a, b }) => `${a.x},${a.z} ${b.x},${b.z}` === shape)!

const one = () => docWith({ w: [0, 0, 4, 0] })

describe('insertWalls', () => {
  it('adds a wall to an empty doc, painted chalk with no bulge', () => {
    const doc = insert(docWith({}), [0, 0, 4, 0])
    expect(shapes(doc)).toEqual(['0,0 4,0'])
    const [added] = Object.values(doc.walls)
    expect(added).toMatchObject({ bulge: 0, paint: { left: 'chalk', right: 'chalk' } })
    expect(doc.walls[added.id]).toBe(added)
  })

  it('splits an existing wall where a new one tees into it, keeping its id on the first piece', () => {
    const doc = insert(one(), [2, 0, 2, 3])
    expect(shapes(doc)).toEqual(['0,0 2,0', '2,0 2,3', '2,0 4,0'])
    expect(doc.walls.w).toMatchObject({ a: at(0, 0), b: at(2, 0) })
  })

  it('splits both walls at a crossing', () => {
    const doc = insert(one(), [2, -2, 2, 2])
    expect(shapes(doc)).toEqual(['0,0 2,0', '2,-2 2,0', '2,0 2,2', '2,0 4,0'])
  })

  it('splits only the new wall when it passes over an existing end (reverse tee)', () => {
    const doc = insert(docWith({ w: [2, 0, 2, 3] }), [0, 0, 4, 0])
    expect(shapes(doc)).toEqual(['0,0 2,0', '2,0 2,3', '2,0 4,0'])
    expect(doc.walls.w).toMatchObject({ a: at(2, 0), b: at(2, 3) })
  })

  it('does not duplicate the overlapping part of a collinear wall', () => {
    const doc = insert(one(), [2, 0, 6, 0])
    expect(shapes(doc)).toEqual(['0,0 2,0', '2,0 4,0', '4,0 6,0'])
  })

  it.each<[string, Ends]>([
    ['fully covered', [1, 0, 3, 0]],
    ['identical', [0, 0, 4, 0]],
    ['reversed identical', [4, 0, 0, 0]],
    ['zero length', [2, 2, 2, 2]],
  ])('reports a %s segment as unchanged', (_name, ends) => {
    expect(insertWalls(one(), [segment(ends)])).toEqual({ unchanged: true })
  })

  it('reports unchanged when several walls together cover the segment', () => {
    const doc = docWith({ w: [0, 0, 2, 0], v: [4, 0, 2, 0] })
    expect(insertWalls(doc, [segment([1, 0, 3, 0])])).toEqual({ unchanged: true })
  })

  it('reports unchanged for no segments', () => {
    expect(insertWalls(one(), [])).toEqual({ unchanged: true })
  })

  it('leaves the existing wall whole at an L corner', () => {
    const before = one()
    const doc = insert(before, [4, 0, 4, 3])
    expect(shapes(doc)).toEqual(['0,0 4,0', '4,0 4,3'])
    expect(doc.walls.w).toBe(before.walls.w)
  })

  it('copies paint and bulge to every piece, in the original direction', () => {
    const before = docWith({ w: [4, 0, 0, 0] })
    before.walls.w.paint = { left: 'sage', right: 'ink' }
    const doc = insert(before, [2, 0, 2, 3])
    expect(doc.walls.w).toMatchObject({ a: at(4, 0), b: at(2, 0), paint: { left: 'sage', right: 'ink' } })
    expect(wallAt(doc, '2,0 0,0')).toMatchObject({ bulge: 0, paint: { left: 'sage', right: 'ink' } })
    expect(wallAt(doc, '2,0 2,3').paint).toEqual({ left: 'chalk', right: 'chalk' })
  })

  it('never mutates the doc it was given', () => {
    const before = addOpening(one(), 'o', 'w', 2)
    const copy = structuredClone(before)
    insert(before, [1, 0, 1, 3])
    insertWalls(before, [segment([1, 0, 1, 3]), segment([2, 0, 2, 3])])
    expect(before).toEqual(copy)
  })

  describe('with openings', () => {
    // A door at offset 2 spans 1.55 to 2.45.
    const withDoor = () => addOpening(one(), 'door', 'w', 2)

    it('refuses to split inside an opening', () => {
      expect(insertWalls(withDoor(), [segment([2, 0, 2, 3])])).toEqual({
        error: "Walls can't cross a door or window",
      })
    })

    it('refuses the whole call when a later segment is blocked', () => {
      const result = insertWalls(withDoor(), [segment([0, 2, 4, 2]), segment([2, 2, 2, -2])])
      expect(result).toHaveProperty('error')
    })

    it('refuses a collinear extension that starts inside an opening', () => {
      expect(insertWalls(withDoor(), [segment([2, 0, 6, 0])])).toHaveProperty('error')
    })

    it('allows a covered segment that ends inside an opening, since nothing splits', () => {
      expect(insertWalls(withDoor(), [segment([0, 0, 2, 0])])).toEqual({ unchanged: true })
    })

    it('moves an opening to the piece that holds it and recomputes the offset', () => {
      const doc = insert(withDoor(), [1, 0, 1, 3])
      expect(doc.walls.w).toMatchObject({ a: at(0, 0), b: at(1, 0) })
      expect(doc.openings.door).toMatchObject({ wallId: wallAt(doc, '1,0 4,0').id, offset: 1 })
    })

    it('keeps an opening on the original id when it is before the split', () => {
      const doc = insert(withDoor(), [3, 0, 3, 3])
      expect(doc.openings.door).toMatchObject({ wallId: 'w', offset: 2 })
    })

    it('places each opening correctly after two splits', () => {
      const before = addOpening(addOpening(docWith({ w: [0, 0, 8, 0] }), 'first', 'w', 1), 'second', 'w', 6.5)
      const doc = insert(before, [3, -1, 3, 1], [5, -1, 5, 1])
      expect(doc.openings.first).toMatchObject({ wallId: 'w', offset: 1 })
      expect(doc.openings.second).toMatchObject({ wallId: wallAt(doc, '5,0 8,0').id, offset: 1.5 })
    })

    it('allows a split exactly at the edge of an opening', () => {
      // A double door at offset 1.8 spans 1 to 2.6.
      const before = addOpening(one(), 'o', 'w', 1.8, 'doubleDoor')
      const doc = insert(before, [1, 0, 1, 3])
      expect(doc.openings.o.offset).toBeCloseTo(0.8)
      expect(doc.openings.o.wallId).toBe(wallAt(doc, '1,0 4,0').id)
    })
  })

  // Only an imported file can be off the grid by less than the tolerance.
  it.each<[string, Ends, Ends]>([
    ['an existing run', [0, 8e-7, 10, 8e-7], [5, -3, 5, 0]],
    ['an existing stem', [5, 8e-7, 5, 3], [0, 0, 10, 0]],
  ])('makes no sliver or gap where %s is a hair off the grid', (_name, existing, drawn) => {
    const walls = Object.values(insert(docWith({ w: existing }), drawn).walls)
    for (const { a, b } of walls) expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeGreaterThan(1)
    const run = walls.filter(({ a, b }) => Math.abs(a.z - b.z) < 1e-3).sort((p, q) => p.a.x - q.a.x)
    expect(run).toHaveLength(2)
    expect(run[0].b).toEqual(run[1].a)
  })

  describe('rectangles', () => {
    const room = (x1: number, z1: number, x2: number, z2: number): Ends[] => [
      [x1, z1, x2, z1],
      [x2, z1, x2, z2],
      [x2, z2, x1, z2],
      [x1, z2, x1, z1],
    ]

    it('shares the common side of adjacent rooms', () => {
      const doc = insert(insert(docWith({}), ...room(0, 0, 4, 3)), ...room(4, 0, 8, 3))
      expect(shapes(doc)).toHaveLength(7)
    })

    it('splits an existing wall under a covered side through the other sides', () => {
      const doc = insert(one(), ...room(1, 0, 3, 2))
      expect(shapes(doc)).toEqual(['0,0 1,0', '1,0 3,0', '1,2 1,0', '3,0 3,2', '3,0 4,0', '3,2 1,2'])
    })

    it('is unchanged when the same room is drawn twice', () => {
      const doc = insert(docWith({}), ...room(0, 0, 4, 3))
      expect(insertWalls(doc, room(0, 0, 4, 3).map(segment))).toEqual({ unchanged: true })
    })
  })
})
