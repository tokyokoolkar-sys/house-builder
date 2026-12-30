// Storeys: splitting, covering, sharp junctions and mitres only ever involve walls of one level.
import { describe, expect, it } from 'vitest'
import type { HouseDoc, Id } from '../../core/types'
import { bendWall, insertWalls, wallsMeeting, type InsertResult, type Segment } from './graph'
import { wallJoins } from './joins'
import { addOpening, at, docWith, type Ends } from './testDocs'

/** The ground walls given, plus an empty level 'l1' above them. */
function house(ground: Record<Id, Ends>, upper: Record<Id, Ends> = {}): HouseDoc {
  const doc = docWith({ ...ground, ...upper })
  doc.levels.push({ id: 'l1', height: 3 })
  for (const id of Object.keys(upper)) doc.walls[id].levelId = 'l1'
  return doc
}

const segment = ([x1, z1, x2, z2]: Ends): Segment => [at(x1, z1), at(x2, z2)]

function docOf(result: InsertResult): HouseDoc {
  if (!('doc' in result)) throw new Error(`expected a new doc, got ${JSON.stringify(result)}`)
  return result.doc
}

const upstairs = (doc: HouseDoc, ...segments: Ends[]) => docOf(insertWalls(doc, segments.map(segment), 'l1'))

/** Every wall of one level as "x1,z1 x2,z2", sorted. */
const shapes = (doc: HouseDoc, levelId: Id) =>
  Object.values(doc.walls)
    .filter((w) => w.levelId === levelId)
    .map(({ a, b }) => `${a.x},${a.z} ${b.x},${b.z}`)
    .sort()

describe('wallsMeeting', () => {
  it('gives the walls it touches on its own level and on those it rises into, and none that is far off', () => {
    const doc = house({ tall: [0, 0, 4, 0], touches: [4, 0, 4, 3], far: [0, 3, 3, 3] }, { over: [2, -1, 2, 1], away: [2, 2, 2, 4] })
    const ids = () => wallsMeeting(doc, doc.walls.tall).map(({ id }) => id)
    expect(ids()).toEqual(['tall', 'touches'])
    doc.walls.tall = { ...doc.walls.tall, heightTo: 'l1' }
    expect(ids()).toEqual(['tall', 'touches', 'over'])
  })
})

describe('insertWalls per level', () => {
  it('adds a wall exactly above a ground wall, and leaves the ground wall alone', () => {
    const before = house({ g: [0, 0, 4, 0] })
    const after = upstairs(before, [0, 0, 4, 0])
    expect(shapes(after, 'l1')).toEqual(['0,0 4,0'])
    expect(after.walls.g).toBe(before.walls.g)
    expect(Object.keys(after.walls)).toHaveLength(2)
  })

  it('does not split a ground wall that an upper wall crosses, nor split itself on it', () => {
    const before = house({ g: [0, 0, 4, 0] })
    const after = upstairs(before, [2, -2, 2, 2])
    expect(after.walls.g).toBe(before.walls.g)
    expect(shapes(after, 'ground')).toEqual(['0,0 4,0'])
    expect(shapes(after, 'l1')).toEqual(['2,-2 2,2'])
  })

  it('lets an upper wall cross a door of the level below', () => {
    const before = addOpening(house({ g: [-2, 0, 2, 0] }), 'door', 'g', 2)
    const after = upstairs(before, [0, -2, 0, 2])
    expect(after.openings.door).toBe(before.openings.door)
  })

  it('still splits upper walls where upper walls meet them, and every piece stays upstairs', () => {
    const before = house({ g: [0, 1, 4, 1] }, { u: [0, 0, 4, 0] })
    const after = upstairs(before, [2, -2, 2, 2])
    expect(shapes(after, 'l1')).toEqual(['0,0 2,0', '2,-2 2,0', '2,0 2,2', '2,0 4,0'])
    expect(after.walls.u).toMatchObject({ levelId: 'l1', a: at(0, 0), b: at(2, 0) })
    expect(shapes(after, 'ground')).toEqual(['0,1 4,1'])
    expect(Object.values(after.walls).every((w) => w.id === 'g' || w.levelId === 'l1')).toBe(true)
  })

  it('judges sharp junctions against the same level only', () => {
    // Leaves (0, 0) a few degrees off the ground wall that starts there.
    const doc = house({ g: [0, 0, 6, 0] })
    expect('doc' in insertWalls(doc, [[at(0, 0), at(6, 1)]], 'l1')).toBe(true)
    expect('error' in insertWalls(doc, [[at(0, 0), at(6, 1)]], 'ground')).toBe(true)
  })
})

describe('bendWall per level', () => {
  it('does not split or cover walls of other levels', () => {
    const before = house({ g: [0, -5, 0, -1] }, { u: [-4, 0, 4, 0] })
    const after = docOf(bendWall(before, 'u', 2))
    expect(after.walls.g).toBe(before.walls.g)
    expect(Object.keys(after.walls)).toHaveLength(2)
    expect(after.walls.u.bulge).toBe(2)
  })

  it('may bend onto the same arc as a wall on another level', () => {
    const before = house({ g: [-2, 0, 2, 0] }, { u: [-2, 0, 2, 0] })
    before.walls.g.bulge = 1
    const after = docOf(bendWall(before, 'u', 1))
    expect(after.walls.u.bulge).toBe(1)
    expect(after.walls.g).toBe(before.walls.g)
  })
})

describe('joins per level', () => {
  // A corner, a tee and a slanted corner, so that both square ends and mitres are in play.
  const plan: Record<Id, Ends> = {
    a: [0, 0, 4, 0],
    b: [4, 0, 4, 4],
    c: [2, 0, 2, 4],
    d: [0, 0, -3, 3],
    e: [-3, 3, 0, 4],
  }

  it('mitres copies stacked over the ground walls exactly as the ground', () => {
    const ground = house(plan)
    const upper = Object.fromEntries(Object.entries(plan).map(([id, ends]) => [`u${id}`, ends]))
    const both = wallJoins(Object.values(house(plan, upper).walls))
    const alone = wallJoins(Object.values(ground.walls))
    for (const id of Object.keys(plan)) {
      expect(both.get(id)).toEqual(alone.get(id))
      expect(both.get(`u${id}`)).toEqual(alone.get(id))
    }
  })

  it('does not mitre a wall to one that only meets it from another level', () => {
    const joins = wallJoins(Object.values(house({ a: [0, 0, 4, 0] }, { b: [4, 0, 4, 4] }).walls))
    expect(joins.get('a')).toEqual([0, 0])
    expect(joins.get('b')).toEqual([0, 0])
  })
})
