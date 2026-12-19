// Tall walls (v5): what is drawn, split, refused and joined on the levels a wall rises through.
import { beforeEach, describe, expect, it } from 'vitest'
import { WALL_CUT_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id } from '../../core/types'
import { useUI } from '../../core/ui'
import { cutHeight, useCutStore } from './cutStore'
import { wallPrisms } from './footprint'
import { bendWall, insertWalls, type InsertResult, type Segment } from './graph'
import { wallBands, wallJoins, type WallEnd } from './joins'
import { addOpening, at, docWith, type Ends } from './testDocs'
import { roomsFor } from './useRooms'
import { wallBoxes } from './wallShape'

const TALL = 'A tall wall already stands here'

/**
 * Ground, l1 and l2, 3 m each. `tall` is a ground wall along z = 0 from x = 0 to 4 that
 * reaches the top of l1; `ground` are plain ground walls and `upper` plain walls of l1.
 */
function house(ground: Record<Id, Ends> = {}, upper: Record<Id, Ends> = {}): HouseDoc {
  const doc = docWith({ tall: [0, 0, 4, 0], ...ground, ...upper })
  doc.levels.push({ id: 'l1', height: 3 }, { id: 'l2', height: 3 })
  doc.walls.tall.heightTo = 'l1'
  for (const id of Object.keys(upper)) doc.walls[id].levelId = 'l1'
  return doc
}

const segment = ([x1, z1, x2, z2]: Ends): Segment => [at(x1, z1), at(x2, z2)]
const draw = (doc: HouseDoc, levelId: Id, ends: Ends) => insertWalls(doc, [segment(ends)], levelId)

function docOf(result: InsertResult): HouseDoc {
  if (!('doc' in result)) throw new Error(`expected a new doc, got ${JSON.stringify(result)}`)
  return result.doc
}

/** Every wall of one level as "x1,z1 x2,z2", sorted. */
const shapes = (doc: HouseDoc, levelId: Id) =>
  Object.values(doc.walls)
    .filter((w) => w.levelId === levelId)
    .map(({ a, b }) => `${a.x},${a.z} ${b.x},${b.z}`)
    .sort()

describe('drawing on a level a tall wall rises into', () => {
  it('splits the tall wall at a tee; the pieces stay tall, on their own level, with their openings', () => {
    const before = addOpening(house(), 'door', 'tall', 3)
    const after = docOf(draw(before, 'l1', [2, 0, 2, 3]))
    expect(shapes(after, 'ground')).toEqual(['0,0 2,0', '2,0 4,0'])
    expect(shapes(after, 'l1')).toEqual(['2,0 2,3'])
    for (const piece of Object.values(after.walls).filter((w) => w.levelId === 'ground')) {
      expect(piece.heightTo).toBe('l1')
    }
    const door = after.openings.door
    expect(after.walls[door.wallId].a).toEqual(at(2, 0))
    expect(door.offset).toBe(1)
  })

  it('keeps a height in metres on both pieces', () => {
    const before = house()
    delete before.walls.tall.heightTo
    before.walls.tall.height = 4.5
    const after = docOf(draw(before, 'l1', [2, 0, 2, 3]))
    expect(Object.values(after.walls).filter((w) => w.height === 4.5)).toHaveLength(2)
  })

  it('refuses a split where an opening is in the way, whatever its height', () => {
    const before = addOpening(house(), 'door', 'tall', 2)
    expect(draw(before, 'l1', [2, 0, 2, 3])).toEqual({ error: "Walls can't cross a door or window" })
  })

  it('refuses a wall along it: on it, past it, inside it or half over it', () => {
    for (const ends of [
      [0, 0, 4, 0],
      [-1, 0, 5, 0],
      [1, 0, 3, 0],
      [3, 0, 6, 0],
    ] as Ends[]) {
      expect(draw(house(), 'l1', ends)).toEqual({ error: TALL })
    }
    // A room side along it refuses the whole room.
    expect(
      insertWalls(house(), [segment([0, 0, 4, 0]), segment([4, 0, 4, 3])], 'l1'),
    ).toEqual({ error: TALL })
  })

  it('draws freely on a level the wall does not reach', () => {
    const after = docOf(draw(house(), 'l2', [0, 0, 4, 0]))
    expect(shapes(after, 'l2')).toEqual(['0,0 4,0'])
    expect(after.walls.tall.b).toEqual(at(4, 0))
  })

  it('leaves the same line on its own level as it always was: nothing to add', () => {
    expect(draw(house(), 'ground', [1, 0, 3, 0])).toEqual({ unchanged: true })
  })

  it("refuses a junction sharper than 30° with it", () => {
    expect(draw(house(), 'l1', [0, 0, 6, 1])).toEqual({ error: "Walls can't meet at less than 30°" })
    expect('doc' in draw(house(), 'l2', [0, 0, 6, 1])).toBe(true)
  })

  it('closes a room with it on that level', () => {
    let doc = house()
    expect(roomsFor(doc, 'l1')).toHaveLength(0)
    for (const ends of [
      [4, 0, 4, 3],
      [4, 3, 0, 3],
      [0, 3, 0, 0],
    ] as Ends[]) {
      doc = docOf(draw(doc, 'l1', ends))
    }
    expect(roomsFor(doc, 'l1')).toHaveLength(1)
  })
})

describe('bending with tall walls', () => {
  it('refuses to bend an upper wall onto a tall one, rather than merging into it', () => {
    const before = house({}, { u: [0, 0, 4, 0] })
    // The upper wall arcs; the tall wall below arcs the same way.
    before.walls.tall.bulge = 1
    expect(bendWall(before, 'u', 1)).toEqual({ error: TALL })
  })

  it('refuses to bend a tall wall onto a wall upstairs', () => {
    const before = house({}, { u: [0, 0, 4, 0] })
    before.walls.u.bulge = 1
    expect(bendWall(before, 'tall', 1)).toEqual({ error: TALL })
  })

  it('splits a wall upstairs that a bent tall wall crosses, and itself', () => {
    const after = docOf(bendWall(house({}, { u: [2, -3, 2, 0.5] }), 'tall', 1))
    expect(shapes(after, 'l1')).toHaveLength(2)
    expect(Object.values(after.walls).filter((w) => w.levelId === 'ground' && w.heightTo === 'l1')).toHaveLength(2)
  })
})

describe('joins at every height', () => {
  // A ground corner under the tall wall's b end, and nothing at its a end.
  const corner = { g: [4, 0, 4, 4] as Ends }
  const plain = (doc: HouseDoc) => wallJoins(Object.values(doc.walls).filter((w) => w.levelId === 'ground'))
  /** v42 (SPEC v42 rule F6): these ends free, reaching half a plain wall past their point; the rest as joined. */
  const freed = (pair: [WallEnd, WallEnd] | undefined, ...free: (0 | 1)[]) => pair!.map((cut, end) => (free.includes(end as 0 | 1) ? WALL_THICKNESS / 2 : cut))

  it('gives a plain house one band per wall, cut as before', () => {
    const doc = house(corner)
    delete doc.walls.tall.heightTo
    const bands = wallBands(doc, 'l1')
    expect(bands.get('tall')).toEqual([{ bottom: 0, top: 3, ends: freed(plain(doc).get('tall'), 0) }])
    expect(bands.get('g')).toEqual([{ bottom: 0, top: 3, ends: freed(plain(doc).get('g'), 1) }])
  })

  it('mitres a tall wall with its neighbours as far up as they stand, and ends it plain above', () => {
    const doc = house(corner)
    const [lower, upper] = wallBands(doc, 'l1').get('tall')!
    expect(lower).toEqual({ bottom: 0, top: 3, ends: freed(plain(doc).get('tall'), 0) })
    // Above the corner both ends are free (v42 rule F6), as a lone wall's.
    expect(upper).toEqual({ bottom: 3, top: 6.2, ends: [WALL_THICKNESS / 2, WALL_THICKNESS / 2] })
  })

  it('mitres a wall upstairs with the tall wall as it would on one level', () => {
    const doc = house(corner, { u: [4, 0, 4, 4] })
    const bands = wallBands(doc, 'l1')
    // The same corner above and below: one band, no seam.
    expect(bands.get('tall')).toEqual([{ bottom: 0, top: 6.2, ends: freed(plain(doc).get('tall'), 0) }])
    expect(bands.get('u')).toEqual([{ bottom: 0, top: 3, ends: freed(plain(doc).get('g'), 1) }])
  })

  it('cuts a tall wall through the slab as it is cut just above it: no seam under the floor', () => {
    // The ground corner runs south, the upstairs wall turns away from it: the cut changes at the slab, not twice.
    const doc = house(corner, { u: [4, 0, 6, -3] })
    const bands = wallBands(doc, 'l1').get('tall')!
    expect(bands.map(({ bottom, top }) => [bottom, top])).toEqual([[0, 3], [3, 6.2]])
    expect(bands[1].ends).not.toEqual(bands[0].ends)
  })

  it('cuts nothing with walls that are not drawn, above the active level', () => {
    const doc = house({}, { u: [4, 0, 4, 4] })
    expect(wallBands(doc, 'ground').get('tall')).toEqual([{ bottom: 0, top: 6.2, ends: [WALL_THICKNESS / 2, WALL_THICKNESS / 2] }])
    expect(wallBands(doc, 'l1').get('tall')).toHaveLength(2)
  })
})

describe('cutHeight of a tall wall', () => {
  beforeEach(() => {
    useHouse.getState().load(house({}, { u: [0, 3, 4, 3] }))
    useUI.setState({ activeLevelId: 'ground', cutaway: 'up' })
    useCutStore.setState({ cut: new Set() })
  })

  it('is its full height when nothing is cut, whichever level is active', () => {
    for (const cutaway of ['up', 'roofOff'] as const) {
      for (const activeLevelId of ['ground', 'l1', 'l2']) {
        useUI.setState({ cutaway, activeLevelId })
        expect(cutHeight('tall')).toBe(6.2)
      }
    }
  })

  it('is cut only while its own level is active', () => {
    useUI.setState({ cutaway: 'down' })
    expect(cutHeight('tall')).toBe(WALL_CUT_HEIGHT)
    useUI.setState({ activeLevelId: 'l1' })
    expect(cutHeight('tall')).toBe(6.2)
    expect(cutHeight('u')).toBe(WALL_CUT_HEIGHT)
  })

  it("follows the camera's set under Cutaway", () => {
    useUI.setState({ cutaway: 'cutaway' })
    expect(cutHeight('tall')).toBe(6.2)
    useCutStore.setState({ cut: new Set(['tall']) })
    expect(cutHeight('tall')).toBe(WALL_CUT_HEIGHT)
  })
})

describe('an opening flush with the wall top', () => {
  it('leaves no box above it, float noise included', () => {
    const doc = addOpening(house(), 'x', 'tall', 2, 'windowSmall')
    // 0.6 + 2.4 and 1.2 + 1.8 come out a hair off 3.
    for (const [sill, height] of [
      [0.6, 2.4],
      [1.2, 1.8],
      [2.2, 0.8],
    ]) {
      Object.assign(doc.openings.x, { sill, height })
      const boxes = wallBoxes(4, Object.values(doc.openings), 3, [0, 0])
      expect(boxes.every((box) => box.top - box.bottom > 1e-6)).toBe(true)
      expect(boxes.filter((box) => box.bottom > sill)).toEqual([])
    }
  })

  it('leaves no prism above it on a curved wall', () => {
    const doc = addOpening(house(), 'x', 'tall', 2, 'windowSmall')
    Object.assign(doc.openings.x, { sill: 1.2, height: 1.8 })
    const wall = { ...doc.walls.tall, bulge: 0.5 }
    const prisms = wallPrisms(wall, Object.values(doc.openings), 3, [0, 0])
    expect(prisms.every((prism) => prism.top - prism.bottom > 1e-6)).toBe(true)
    expect(prisms.filter((prism) => prism.bottom > 1.2)).toEqual([])
  })

  it('clips boxes to the stretch of height asked for', () => {
    const doc = addOpening(house(), 'x', 'tall', 2, 'windowSmall')
    Object.assign(doc.openings.x, { sill: 0.5, height: 5 })
    const boxes = wallBoxes(4, Object.values(doc.openings), 6, [0, 0], 3)
    expect(boxes.map(({ bottom, top }) => [bottom, top])).toEqual([
      [3, 6],
      [5.5, 6],
      [3, 6],
    ])
  })
})
