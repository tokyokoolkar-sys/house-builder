import { describe, expect, it } from 'vitest'
import type { HouseDoc } from '../../core/types'
import { arcOf } from './arc'
import { bendWall, insertWalls, type InsertResult, type Segment } from './graph'
import { addOpening, at, docWith, type Ends } from './testDocs'
import { wallLength } from './wallMath'
import { standingProblem } from '../openings/stand'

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
    expect(added).toMatchObject({
      bulge: 0,
      finish: {
        left: { kind: 'plaster', color: 'chalk' },
        right: { kind: 'plaster', color: 'chalk' },
      },
    })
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
    expect(insertWalls(doc, [segment([1, 0, 3, 0])])).toEqual({
      unchanged: true,
    })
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

  it('copies finishes and bulge to every piece, in the original direction', () => {
    const before = docWith({ w: [4, 0, 0, 0] })
    before.walls.w.finish = {
      left: { kind: 'plaster', color: 'sage' },
      right: { kind: 'plaster', color: 'ink' },
    }
    const doc = insert(before, [2, 0, 2, 3])
    expect(doc.walls.w).toMatchObject({
      a: at(4, 0),
      b: at(2, 0),
      finish: {
        left: { kind: 'plaster', color: 'sage' },
        right: { kind: 'plaster', color: 'ink' },
      },
    })
    expect(wallAt(doc, '2,0 0,0')).toMatchObject({
      bulge: 0,
      finish: {
        left: { kind: 'plaster', color: 'sage' },
        right: { kind: 'plaster', color: 'ink' },
      },
    })
    expect(wallAt(doc, '2,0 2,3').finish).toEqual({
      left: { kind: 'plaster', color: 'chalk' },
      right: { kind: 'plaster', color: 'chalk' },
    })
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

    // v44 (SPEC v44 F7): the split it makes under the door is a plain one, so the door crosses it and stands.
    it('takes a collinear extension that starts inside an opening, the door crossing the split', () => {
      const result = insertWalls(withDoor(), [segment([2, 0, 6, 0])])
      expect(result).toHaveProperty('doc')
      const doc = (result as { doc: HouseDoc }).doc
      expect(standingProblem(doc, doc.openings.door)).toBeNull()
    })

    it('allows a covered segment that ends inside an opening, since nothing splits', () => {
      expect(insertWalls(withDoor(), [segment([0, 0, 2, 0])])).toEqual({
        unchanged: true,
      })
    })

    it('moves an opening to the piece that holds it and recomputes the offset', () => {
      const doc = insert(withDoor(), [1, 0, 1, 3])
      expect(doc.walls.w).toMatchObject({ a: at(0, 0), b: at(1, 0) })
      expect(doc.openings.door).toMatchObject({
        wallId: wallAt(doc, '1,0 4,0').id,
        offset: 1,
      })
    })

    it('keeps an opening on the original id when it is before the split', () => {
      const doc = insert(withDoor(), [3, 0, 3, 3])
      expect(doc.openings.door).toMatchObject({ wallId: 'w', offset: 2 })
    })

    it('places each opening correctly after two splits', () => {
      const before = addOpening(addOpening(docWith({ w: [0, 0, 8, 0] }), 'first', 'w', 1), 'second', 'w', 6.5)
      const doc = insert(before, [3, -1, 3, 1], [5, -1, 5, 1])
      expect(doc.openings.first).toMatchObject({ wallId: 'w', offset: 1 })
      expect(doc.openings.second).toMatchObject({
        wallId: wallAt(doc, '5,0 8,0').id,
        offset: 1.5,
      })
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
      expect(insertWalls(doc, room(0, 0, 4, 3).map(segment))).toEqual({
        unchanged: true,
      })
    })
  })
})

/** Walls as "x1,z1 x2,z2 bulge", rounded, sorted. */
const curves = (doc: HouseDoc) => {
  const round = (v: number) => Math.round(v * 1000) / 1000 + 0
  return Object.values(doc.walls)
    .map(({ a, b, bulge }) => `${round(a.x)},${round(a.z)} ${round(b.x)},${round(b.z)} ${round(bulge)}`)
    .sort()
}

const bulged = (walls: Record<string, Ends>, bulges: Record<string, number>) => {
  const doc = docWith(walls)
  for (const [id, bulge] of Object.entries(bulges)) doc.walls[id].bulge = bulge
  return doc
}

const docOf = (result: InsertResult): HouseDoc => {
  if (!('doc' in result)) throw new Error(`expected a new doc, got ${JSON.stringify(result)}`)
  return result.doc
}

const total = (doc: HouseDoc, ids: string[]) => ids.reduce((sum, id) => sum + wallLength(doc.walls[id]), 0)

const circles = (doc: HouseDoc) =>
  Object.values(doc.walls).flatMap((w) => {
    const arc = arcOf(w)
    return arc ? [[arc.center.x, arc.center.z, arc.radius].map((v) => Math.round(v * 1e6) / 1e6 + 0).join()] : []
  })

// (0,0)→(4,0) bowing 1 m to -z: radius 2.5 around (2, 1.5).
const arch = () => bulged({ w: [0, 0, 4, 0] }, { w: 1 })
/** the bulge of either half of the arch: 2.5 (1 - 2/√5) */
const HALF_ARCH = Math.round(2.5 * (1 - 2 / Math.sqrt(5)) * 1000) / 1000
// A half circle of radius 5 around the origin, bowing to -z; 5π long.
const dome = () => bulged({ w: [-5, 0, 5, 0] }, { w: 5 })

describe('insertWalls with arcs', () => {
  it('splits a straight wall and an arc where they cross, keeping the circle and the length', () => {
    const before = arch()
    const doc = insert(before, [2, -3, 2, 3])
    expect(curves(doc)).toEqual([`0,0 2,-1 ${HALF_ARCH}`, '2,-1 2,3 0', `2,-1 4,0 ${HALF_ARCH}`, '2,-3 2,-1 0'].sort())
    expect(circles(doc)).toEqual(['2,1.5,2.5', '2,1.5,2.5'])
    const pieces = Object.values(doc.walls).filter((w) => w.bulge !== 0)
    expect(
      total(
        doc,
        pieces.map((w) => w.id),
      ),
    ).toBeCloseTo(wallLength(before.walls.w), 6)
  })

  it('draws an arc segment, split where it crosses a straight wall', () => {
    const doc = docOf(insertWalls(docWith({ w: [2, -3, 2, 3] }), [[at(0, 0), at(4, 0), 1]]))
    expect(curves(doc)).toEqual([`0,0 2,-1 ${HALF_ARCH}`, '2,-1 2,3 0', `2,-1 4,0 ${HALF_ARCH}`, '2,-3 2,-1 0'].sort())
  })

  it('splits two arcs where they cross', () => {
    // Radius 5 around (0,0) bowing east, and around (8,0) bowing west: they cross at (4,±3).
    const before = bulged({ w: [0, -5, 0, 5] }, { w: 5 })
    const doc = docOf(insertWalls(before, [[at(8, -5), at(8, 5), -5]]))
    const ends = Object.values(doc.walls)
      .map(({ a, b }) => `${a.x},${a.z} ${b.x},${b.z}`)
      .sort()
    expect(ends).toEqual(['0,-5 4,-3', '4,-3 4,3', '4,-3 4,3', '4,3 0,5', '4,3 8,5', '8,-5 4,-3'])
    expect(new Set(circles(doc))).toEqual(new Set(['0,0,5', '8,0,5']))
    const first = Object.values(doc.walls).filter((w) => arcOf(w)!.center.x < 4)
    expect(
      total(
        doc,
        first.map((w) => w.id),
      ),
    ).toBeCloseTo(wallLength(before.walls.w), 6)
  })

  it.each<[string, Segment]>([
    ['the same arc', [at(-5, 0), at(5, 0), 5]],
    ['the same arc backwards', [at(5, 0), at(-5, 0), -5]],
  ])('reports %s as unchanged', (_name, drawn) => {
    expect(insertWalls(dome(), [drawn])).toEqual({ unchanged: true })
  })

  it('adds only the stretch of a circle that no wall covers', () => {
    // The quarter from (-5,0) to (0,-5).
    const quarter = 5 * (1 - Math.cos(Math.PI / 4))
    const doc = docOf(insertWalls(bulged({ q: [-5, 0, 0, -5] }, { q: quarter }), [[at(-5, 0), at(5, 0), 5]]))
    const q = Math.round(quarter * 1000) / 1000
    expect(curves(doc)).toEqual([`-5,0 0,-5 ${q}`, `0,-5 5,0 ${q}`])
  })

  it('lets two half circles join the same two points', () => {
    const doc = docOf(insertWalls(dome(), [[at(-5, 0), at(5, 0), -5]]))
    expect(curves(doc)).toEqual(['-5,0 5,0 -5', '-5,0 5,0 5'])
  })

  it('moves openings to the piece of the arc that holds them, measured along the arc', () => {
    const before = addOpening(addOpening(dome(), 'near', 'w', 3), 'far', 'w', 12)
    const doc = insert(before, [0, -7, 0, -3])
    expect(doc.openings.near).toMatchObject({ wallId: 'w', offset: 3 })
    expect(doc.walls[doc.openings.far.wallId].a).toEqual(at(0, -5))
    expect(doc.openings.far.offset).toBeCloseTo(12 - 2.5 * Math.PI)
  })

  it('refuses to split an arc inside an opening', () => {
    const before = addOpening(dome(), 'door', 'w', 2.5 * Math.PI)
    expect(insertWalls(before, [segment([0, -7, 0, -3])])).toEqual({
      error: "Walls can't cross a door or window",
    })
  })
})

describe('bendWall', () => {
  const flat = () => docWith({ w: [0, 0, 4, 0] })

  it('bows a wall without touching the doc it was given', () => {
    const before = addOpening(flat(), 'door', 'w', 2)
    before.walls.w.finish = {
      left: { kind: 'plaster', color: 'sage' },
      right: { kind: 'plaster', color: 'ink' },
    }
    const copy = structuredClone(before)
    const doc = docOf(bendWall(before, 'w', 0.5))
    expect(before).toEqual(copy)
    expect(doc.walls).toEqual({ w: { ...copy.walls.w, bulge: 0.5 } })
    expect(doc.openings.door).toEqual(copy.openings.door)
  })

  it('straightens a curved wall', () => {
    expect(docOf(bendWall(arch(), 'w', 0)).walls.w.bulge).toBe(0)
  })

  it('reports unchanged for the same bulge or a missing wall', () => {
    expect(bendWall(arch(), 'w', 1)).toEqual({ unchanged: true })
    expect(bendWall(arch(), 'nope', 0)).toEqual({ unchanged: true })
  })

  it('refuses more than a half circle', () => {
    expect(bendWall(flat(), 'w', 2.25)).toHaveProperty('error')
    expect(bendWall(flat(), 'w', -2)).toHaveProperty('doc')
  })

  it('keeps the other walls of a room as they are', () => {
    const room = docWith({
      n: [0, 0, 4, 0],
      e: [4, 0, 4, 4],
      s: [4, 4, 0, 4],
      w: [0, 4, 0, 0],
    })
    const doc = docOf(bendWall(room, 'n', 1))
    expect(Object.keys(doc.walls).sort()).toEqual(['e', 'n', 's', 'w'])
    expect(doc.walls.e).toBe(room.walls.e)
    expect(doc.walls.n.bulge).toBe(1)
  })

  it('splits both walls where the bend crosses another', () => {
    const before = docWith({ w: [0, 0, 4, 0], v: [2, -3, 2, -1] })
    before.walls.w.finish = {
      left: { kind: 'plaster', color: 'sage' },
      right: { kind: 'plaster', color: 'ink' },
    }
    const doc = docOf(bendWall(before, 'w', 2))
    const quarter = Math.round(2 * (1 - Math.cos(Math.PI / 4)) * 1000) / 1000
    expect(curves(doc)).toEqual([`0,0 2,-2 ${quarter}`, `2,-2 4,0 ${quarter}`, '2,-2 2,-1 0', '2,-3 2,-2 0'].sort())
    expect(doc.walls.w).toMatchObject({
      a: at(0, 0),
      finish: {
        left: { kind: 'plaster', color: 'sage' },
        right: { kind: 'plaster', color: 'ink' },
      },
    })
    expect(
      total(
        doc,
        Object.values(doc.walls)
          .filter((x) => x.bulge)
          .map((x) => x.id),
      ),
    ).toBeCloseTo(2 * Math.PI, 6)
  })

  it('refuses a bend that would only touch another wall, where the two would meet at 0°', () => {
    const doc = docWith({ w: [0, 0, 4, 0], t: [0, -1, 4, -1] })
    expect(bendWall(doc, 'w', 1)).toEqual({
      error: "Walls can't meet at less than 30°",
    })
  })

  it('refuses a bend that would cross another wall through its door, changing nothing', () => {
    const before = addOpening(docWith({ w: [0, 0, 4, 0], v: [2, -3, 2, -1] }), 'door', 'v', 1)
    const copy = structuredClone(before)
    expect(bendWall(before, 'w', 2)).toEqual({
      error: "Walls can't cross a door or window",
    })
    expect(before).toEqual(copy)
  })

  it('refuses a bend that would split the wall inside its own opening', () => {
    // The new crossing is at the top of the arc, where the window ends up.
    const before = addOpening(docWith({ w: [0, 0, 4, 0], v: [2, -3, 2, -1] }), 'o', 'w', 3, 'windowSmall')
    expect(bendWall(before, 'w', 2)).toEqual({
      error: "Walls can't cross a door or window",
    })
  })

  it('moves openings onto the new pieces', () => {
    const before = addOpening(docWith({ w: [0, 0, 4, 0], v: [2, -3, 2, -1] }), 'o', 'w', 5, 'windowSmall')
    const doc = docOf(bendWall(before, 'w', 2))
    expect(doc.openings.o.wallId).not.toBe('w')
    expect(doc.openings.o.offset).toBeCloseTo(5 - Math.PI)
  })

  it('refuses when an opening would end up past the new end margin', () => {
    // 2π long as a half circle, 4 m straight.
    const before = addOpening(bulged({ w: [0, 0, 4, 0] }, { w: 2 }), 'o', 'w', 5, 'windowSmall')
    expect(bendWall(before, 'w', 0)).toEqual({
      error: 'A door or window would no longer fit on the wall',
    })
  })

  it('bends a wall holding a door or a window, which follow the curve (SPEC v16 rule 7)', () => {
    expect(bendWall(addOpening(flat(), 'o', 'w', 2), 'w', 2)).toHaveProperty('doc')
    expect(bendWall(addOpening(flat(), 'o', 'w', 2, 'windowSmall'), 'w', 2)).toHaveProperty('doc')
  })

  it('refuses to bow a wall off the lot', () => {
    const edge = docWith({ w: [0, -12, 4, -12] })
    expect(bendWall(edge, 'w', 0.5)).toEqual({
      error: 'Walls must stay on the lot',
    })
    expect(bendWall(edge, 'w', -0.5)).toHaveProperty('doc')
  })

  it('does not duplicate a wall bent onto another of the same circle', () => {
    const before = bulged({ keep: [0, 0, 4, 0], w: [0, 0, 4, 0] }, { keep: 1 })
    const doc = docOf(bendWall(before, 'w', 1))
    expect(Object.keys(doc.walls)).toEqual(['keep'])
  })

  it('drops only the covered stretch, and keeps the id on what is left', () => {
    // A quarter of the half circle already stands.
    const quarter = 2 * (1 - Math.cos(Math.PI / 4))
    const before = bulged({ q: [0, 0, 2, -2], w: [0, 0, 4, 0] }, { q: quarter })
    const doc = docOf(bendWall(before, 'w', 2))
    expect(Object.keys(doc.walls).sort()).toEqual(['q', 'w'])
    expect(doc.walls.w).toMatchObject({ a: at(2, -2), b: at(4, 0) })
  })

  it('refuses to swallow an opening into another wall', () => {
    const before = addOpening(bulged({ keep: [0, 0, 4, 0], w: [0, 0, 4, 0] }, { w: 1 }), 'o', 'w', 2, 'windowSmall')
    expect(bendWall(before, 'w', 0)).toEqual({
      error: "A door or window can't be merged into another wall",
    })
  })
})

describe('junctions sharper than 30°', () => {
  const refused = { error: "Walls can't meet at less than 30°" }
  const draw = (doc: HouseDoc, ...segments: Ends[]) => insertWalls(doc, segments.map(segment))
  /** A wall from the origin, 4 m long, `degrees` from +x. */
  const ray = (degrees: number): Segment => [
    at(0, 0),
    at(4 * Math.cos((degrees * Math.PI) / 180), 4 * Math.sin((degrees * Math.PI) / 180)),
  ]

  it('refuses under 30° between two walls from one point, and allows 30°', () => {
    expect(insertWalls(one(), [ray(29.9)])).toEqual(refused)
    expect(insertWalls(one(), [ray(30)])).toHaveProperty('doc')
  })

  it.each<[string, Ends]>([
    ['45°', [0, 0, 3, 3]],
    ['a right angle', [0, 0, 0, 3]],
    ['a straight run', [4, 0, 6, 0]],
    ['a collinear wall over the same end', [0, 0, 6, 0]],
  ])('allows %s', (_name, drawn) => {
    expect(draw(one(), drawn)).toHaveProperty('doc')
  })

  it.each<[string, Ends, Ends]>([
    ['18° apart', [0, 0, 1, 2], [0, 0, 2, 2]],
    ['9° apart', [0, 0, 6, 1], [0, 0, 4, 0]],
  ])('refuses to draw two walls %s', (_name, first, second) => {
    expect(draw(docWith({}), first, second)).toEqual(refused)
  })

  it('refuses a shallow crossing, which would split both walls into a sharp junction', () => {
    expect(draw(docWith({ w: [0, 0, 8, 0] }), [0, -1, 8, 1])).toEqual(refused)
  })

  it('refuses a rectangle whose side leaves a slanted wall too sharply, as a whole', () => {
    const slanted = docWith({ s: [0, 0, 4, 1] })
    expect(draw(slanted, [0, 0, 4, 0], [4, 0, 4, 3], [4, 3, 0, 3], [0, 3, 0, 0])).toEqual(refused)
  })

  it('leaves alone a sharp junction that the edit does not touch', () => {
    const doc = docWith({ p: [0, 0, 4, 0], q: [0, 0, 4, 1] })
    expect(draw(doc, [0, 5, 4, 5])).toHaveProperty('doc')
  })

  it.each<[string, Ends, Ends, number]>([
    ['into two pieces a few millimetres apart', [0, 0, 1, 2], [0, 0, 2, 2], -0.25],
    ['into two pieces a few centimetres apart', [0, 0, -3, -4], [0, 0, 0, -1], -1],
    ['to pass just beside the free end of its neighbour', [0, 0, 6, 1], [0, 0, 4, 0], 0.75],
  ])('refuses a bend %s', (_name, bent, other, bulge) => {
    const doc = docWith({ bent, other })
    // The first case needs the second wall bent, the others the first.
    const id = bulge === -0.25 ? 'other' : 'bent'
    expect(bendWall(doc, id, bulge)).toEqual(refused)
  })

  it('refuses a bend that closes a corner past 30°, and allows one just short of it', () => {
    // West end: w leaves east, v leaves north, which is the side a positive bulge bows to.
    const corner = docWith({ w: [0, 0, 4, 0], v: [0, 0, 0, -4] })
    expect(bendWall(corner, 'w', 1)).toHaveProperty('doc')
    expect(bendWall(corner, 'w', 1.25)).toEqual(refused)
    expect(bendWall(corner, 'w', -2)).toHaveProperty('doc')
  })

  it('allows a round tower: a half circle, its chord, then the other half', () => {
    const half = docOf(bendWall(one(), 'w', 2))
    const dee = insert(half, [0, 0, 4, 0])
    const chord = Object.values(dee.walls).find((w) => w.id !== 'w')!
    const tower = docOf(bendWall(dee, chord.id, -2))
    expect(
      Object.values(tower.walls)
        .map((w) => w.bulge)
        .sort(),
    ).toEqual([-2, 2])
  })
})
