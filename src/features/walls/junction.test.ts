import { describe, expect, it } from 'vitest'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Vec2 } from '../../core/types'
import { BLOCKED } from './graph'
import { junctionLabel, movedWalls, moveJunction, NO_WALL, selectedJunctions, TOO_SHORT, wallsEndingAt } from './junction'
import { ALREADY } from './place'
import { addOpening, at, docWith } from './testDocs'
import { roomsFor } from './useRooms'
import { wallPointAt } from './wallMath'

const SHARP = "Walls can't meet at less than 30°"
const OFF_LOT = 'Walls must stay on the lot'
const TALL = 'A tall wall already stands here'

/** A 4 × 3 house: its corner (0, 0) is where n and w meet. */
const house = () => docWith({ n: [0, 0, 4, 0], e: [4, 0, 4, 3], s: [4, 3, 0, 3], w: [0, 3, 0, 0] })

function moved(doc: HouseDoc, from: Vec2, to: Vec2, levelId: Id = 'ground'): HouseDoc {
  const result = moveJunction(doc, levelId, from, to)
  if ('error' in result) throw new Error(`expected a moved doc, got "${result.error}"`)
  return result.doc
}

/** Every wall of one level as "x1,z1 x2,z2", sorted. */
const shapes = (doc: HouseDoc, levelId: Id = 'ground') =>
  Object.values(doc.walls)
    .filter((w) => w.levelId === levelId)
    .map(({ a, b }) => `${a.x},${a.z} ${b.x},${b.z}`)
    .sort()

/** `doc` with a level 'l1' on top. */
function twoLevels(doc: HouseDoc): HouseDoc {
  doc.levels.push({ id: 'l1', height: 3 })
  return doc
}

describe('a move asked about twice', () => {
  const store = () => useHouse.getState()
  const ask = (to: Vec2, doc = store().doc) => moveJunction(doc, 'ground', at(0, 0), to)
  const plain = (to: Vec2) => moveJunction(structuredClone(store().doc), 'ground', at(0, 0), to)

  it('is worked out once for the ghost and for letting go, and given out no more after that', () => {
    store().load(house())
    const ghost = ask(at(-1, 0))
    const released = ask(at(-1, 0))
    expect(released).toBe(ghost)
    // What was let go of is written into: whoever asks next gets a house of their own.
    const next = ask(at(-1, 0))
    expect(next).not.toBe(ghost)
    expect(next).toEqual(ghost)
  })

  it('is worked out anew for another place, another house, and a house that may still change', () => {
    store().load(house())
    ask(at(-1, 0))
    expect(ask(at(-1.5, 0))).toEqual(plain(at(-1.5, 0)))
    ask(at(-1, 0))
    store().commit('Thicker', (d) => void (d.walls.n.thickness = 0.4))
    expect(ask(at(-1, 0))).toEqual(plain(at(-1, 0)))
    const copy = structuredClone(store().doc)
    ask(at(-1, 0), copy)
    copy.walls.w.locked = true
    expect(ask(at(-1, 0), copy)).toEqual({ error: 'Locked' })
  })
})

describe('wallsEndingAt', () => {
  it('lists the walls of the level with an end at the point, and which end', () => {
    expect(wallsEndingAt(house(), 'ground', at(0, 0))).toEqual([
      { wallId: 'n', end: 'a' },
      { wallId: 'w', end: 'b' },
    ])
    expect(wallsEndingAt(house(), 'ground', at(4, 0))).toEqual([
      { wallId: 'n', end: 'b' },
      { wallId: 'e', end: 'a' },
    ])
  })

  it('counts an end within a millimetre, and no further', () => {
    expect(wallsEndingAt(house(), 'ground', at(0.0009, 0))).toHaveLength(2)
    expect(wallsEndingAt(house(), 'ground', at(0.002, 0))).toEqual([])
    // The middle of a wall is no end of it.
    expect(wallsEndingAt(house(), 'ground', at(2, 0))).toEqual([])
  })

  it("lists the level's own walls only", () => {
    const doc = twoLevels(house())
    doc.walls.u = { ...structuredClone(doc.walls.n), id: 'u', levelId: 'l1' }
    expect(wallsEndingAt(doc, 'ground', at(0, 0)).map((e) => e.wallId)).toEqual(['n', 'w'])
    expect(wallsEndingAt(doc, 'l1', at(0, 0)).map((e) => e.wallId)).toEqual(['u'])
  })
})

describe('moveJunction: which walls move, and how', () => {
  it('moves both walls of a house corner and leaves them joined', () => {
    const doc = house()
    const after = moved(doc, at(0, 0), at(-1, -1))
    expect(shapes(after)).toEqual(shapes(docWith({ n: [-1, -1, 4, 0], e: [4, 0, 4, 3], s: [4, 3, 0, 3], w: [0, 3, -1, -1] })))
    expect(wallsEndingAt(after, 'ground', at(-1, -1)).map((e) => e.wallId).sort()).toEqual(['n', 'w'])
    // Still a closed house, and nothing else was touched.
    expect(roomsFor(after, 'ground')).toHaveLength(1)
    expect(after.walls.e).toBe(doc.walls.e)
    expect(after.walls.s).toBe(doc.walls.s)
  })

  it('moves a T junction along the through wall, all three walls with it', () => {
    const doc = docWith({ left: [0, 0, 4, 0], right: [4, 0, 8, 0], stem: [4, 0, 4, 4] })
    const after = moved(doc, at(4, 0), at(6, 0))
    expect(shapes(after)).toEqual(shapes(docWith({ left: [0, 0, 6, 0], right: [6, 0, 8, 0], stem: [6, 0, 4, 4] })))
    expect(wallsEndingAt(after, 'ground', at(6, 0))).toHaveLength(3)
  })

  it('moves every wall that ends there, selected or not', () => {
    // Nothing says which walls were selected: all four meeting walls follow.
    const doc = docWith({ n: [0, 0, 4, 0], s: [0, 0, 0, 4], e: [0, 0, 3, 3], w: [0, 0, -3, 3] })
    const after = moved(doc, at(0, 0), at(0, -2))
    expect(wallsEndingAt(after, 'ground', at(0, -2))).toHaveLength(4)
    expect(wallsEndingAt(after, 'ground', at(0, 0))).toEqual([])
  })

  it('splits a wall that the moved end lands in the middle of', () => {
    const doc = docWith({ n: [0, 0, 4, 0], w: [0, 3, 0, 0], x: [6, -4, 6, 6] })
    const after = moved(doc, at(0, 0), at(6, 1))
    expect(shapes(after)).toEqual(shapes(docWith({ n: [6, 1, 4, 0], w: [0, 3, 6, 1], x: [6, -4, 6, 1], y: [6, 1, 6, 6] })))
    // The first piece keeps the id; all four walls now meet at the point.
    expect(after.walls.x.b).toEqual(at(6, 1))
    expect(wallsEndingAt(after, 'ground', at(6, 1))).toHaveLength(4)
  })

  it('joins a junction that the moved end lands on exactly, without splitting anything', () => {
    const doc = docWith({ n: [0, 0, 4, 0], w: [0, 6, 0, 0], p: [8, 0, 8, 5], q: [8, 0, 12, 0] })
    const after = moved(doc, at(0, 0), at(8, 0))
    expect(Object.keys(after.walls).sort()).toEqual(['n', 'p', 'q', 'w'])
    expect(wallsEndingAt(after, 'ground', at(8, 0))).toHaveLength(4)
  })

  it('splits the moved wall where another wall crosses it, and its opening goes to the piece that holds it', () => {
    // Moving n's end makes it cross x; the window is on the far side of the crossing.
    const doc = addOpening(docWith({ n: [0, 0, 6, 0], x: [2, -3, 2, -1] }), 'win', 'n', 5, 'windowSmall')
    const after = moved(doc, at(6, 0), at(6, -6))
    expect(shapes(after)).toEqual(shapes(docWith({ n: [0, 0, 2, -2], m: [2, -2, 6, -6], x: [2, -3, 2, -2], y: [2, -2, 2, -1] })))
    const window = after.openings.win
    expect(after.walls[window.wallId].a).toEqual(at(2, -2))
    // 5 m from the fixed end a, as before; the crossing is 2.83 m along.
    expect(window.offset).toBeCloseTo(5 - Math.hypot(2, 2))
  })

  it('keeps every other field of a wall: finishes, lower bands and ids', () => {
    const doc = docWith({ s: [0, 0, 4, 0] })
    doc.walls.s.finish = { left: { kind: 'brick', color: 'clay' }, right: { kind: 'wood', color: '#aabbcc' } }
    doc.walls.s.band = { right: { height: 1.2, finish: { kind: 'stone', color: 'slate' } } }
    const after = moved(doc, at(4, 0), at(4, 3))
    expect(after.walls.s).toEqual({ ...doc.walls.s, b: at(4, 3) })
  })
})

describe('moveJunction: curves', () => {
  it('keeps a curved wall bulge while the chord allows it, and holds it to half the chord when it does not', () => {
    const doc = docWith({ c: [0, 0, 4, 0], d: [0, 6, 4, 6] })
    doc.walls.c.bulge = 1.5
    doc.walls.d.bulge = -1.5
    expect(moved(doc, at(4, 0), at(6, 0)).walls.c.bulge).toBe(1.5)
    expect(moved(doc, at(4, 0), at(2, 0)).walls.c.bulge).toBe(1)
    expect(moved(doc, at(4, 6), at(2, 6)).walls.d.bulge).toBe(-1)
  })
})

describe('moveJunction: openings', () => {
  // A 6 m wall with a door 4 m from its a end.
  const door = () => addOpening(docWith({ s: [0, 0, 6, 0] }), 'd', 's', 4)

  it('keeps an opening where it stands in the world when the b end moves', () => {
    const after = moved(door(), at(6, 0), at(8, 0))
    expect(after.openings.d.offset).toBe(4)
    expect(wallPointAt(after.walls.s, after.openings.d.offset)).toEqual(at(4, 0))
  })

  it('keeps an opening where it stands in the world when the a end moves', () => {
    const after = moved(door(), at(0, 0), at(-2, 0))
    expect(after.openings.d.offset).toBeCloseTo(6)
    const place = wallPointAt(after.walls.s, after.openings.d.offset)
    expect(place.x).toBeCloseTo(4)
    expect(place.z).toBeCloseTo(0)
  })

  it('refuses an opening that would be left too close to the wall end, with the openings rule', () => {
    // The door spans 2.55 to 3.45 on a 4 m wall.
    const doc = addOpening(docWith({ s: [0, 0, 4, 0] }), 'd', 's', 3)
    expect(moveJunction(doc, 'ground', at(4, 0), at(3.2, 0))).toEqual({ error: 'Too close to the wall end' })
    expect('doc' in moveJunction(doc, 'ground', at(4, 0), at(3.6, 0))).toBe(true)
    // From the a end the door keeps its distance from b, so it fits until the wall is nearly gone.
    expect('doc' in moveJunction(doc, 'ground', at(0, 0), at(0.5, 0))).toBe(true)
    expect(moveJunction(doc, 'ground', at(0, 0), at(2.8, 0))).toEqual({ error: 'Too close to the wall end' })
  })

  it('keeps a door on a curve made tighter, which it bends along (SPEC v16 rule 7)', () => {
    // 0.5 m of bow over 4 m is gentle; over 1.6 m the same bow is a tight circle.
    const doc = addOpening(docWith({ c: [0, 0, 4, 0] }), 'd', 'c', 1)
    doc.walls.c.bulge = 0.5
    expect(moveJunction(doc, 'ground', at(4, 0), at(1.6, 0))).toHaveProperty('doc')
  })

  it('does not refuse a wall for an opening that already stood above its top', () => {
    const doc = addOpening(docWith({ s: [0, 0, 6, 0] }), 'w', 's', 3, 'windowTall')
    // Sill 0.6 and 3 m tall under a 3 m wall: red already, as after a lower level height.
    doc.openings.w.height = 3
    expect('doc' in moveJunction(doc, 'ground', at(6, 0), at(7, 0))).toBe(true)
  })

  it('refuses a split inside an opening with the existing toast', () => {
    // The corner lands in the middle of the door's span on x.
    const doc = addOpening(docWith({ n: [0, 0, 4, 0], w: [0, 3, 0, 0], x: [6, -4, 6, 6] }), 'd', 'x', 5)
    expect(moveJunction(doc, 'ground', at(0, 0), at(6, 1))).toEqual({ error: BLOCKED })
  })

  it('moves the openings of a wall that joins others', () => {
    const doc = addOpening(house(), 'd', 'n', 2)
    const after = moved(doc, at(0, 0), at(-1, -1))
    // n grows from 4 m to 5.1 m, and the door stays 2 m from the far end.
    expect(after.openings.d.wallId).toBe('n')
    expect(after.openings.d.offset).toBeCloseTo(Math.hypot(5, 1) - 2)
  })
})

describe('moveJunction: refusals', () => {
  it('refuses a junction under 30°', () => {
    const doc = docWith({ a: [0, 0, 4, 0], b: [4, 0, 4, 4] })
    // a would leave (4, 0) 16° from b.
    expect(moveJunction(doc, 'ground', at(0, 0), at(3, 3.5))).toEqual({ error: SHARP })
    expect('doc' in moveJunction(doc, 'ground', at(0, 0), at(0, 3.5))).toBe(true)
  })

  it('refuses a point off the lot, and allows the edge of it', () => {
    expect(moveJunction(house(), 'ground', at(0, 0), at(13, 0))).toEqual({ error: OFF_LOT })
    const lone = docWith({ s: [0, 0, 4, 0] })
    expect('doc' in moveJunction(lone, 'ground', at(4, 0), at(12, 0))).toBe(true)
    expect(moveJunction(lone, 'ground', at(4, 0), at(12.5, 0))).toEqual({ error: OFF_LOT })
  })

  it('refuses a wall laid over another', () => {
    // a would lie along b.
    const doc = docWith({ a: [0, 0, 4, 0], b: [4, 0, 4, 3] })
    expect(moveJunction(doc, 'ground', at(0, 0), at(4, 2))).toEqual({ error: ALREADY })
  })

  it('refuses a wall shorter than 0.1 m, and allows exactly 0.1 m', () => {
    const doc = docWith({ s: [0, 0, 4, 0] })
    expect(moveJunction(doc, 'ground', at(4, 0), at(0.05, 0))).toEqual({ error: TOO_SHORT })
    expect(moveJunction(doc, 'ground', at(4, 0), at(0, 0))).toEqual({ error: TOO_SHORT })
    expect('doc' in moveJunction(doc, 'ground', at(4, 0), at(0.1, 0))).toBe(true)
  })

  it('refuses a wall that would reach a level where a tall wall already stands on its line', () => {
    const doc = twoLevels(docWith({ t: [0, 0, 4, 0], u: [6, 0, 6, 5] }))
    doc.walls.t.heightTo = 'l1'
    doc.walls.u.levelId = 'l1'
    // u would run from x = 6 to 3, over the tall wall's last metre.
    expect(moveJunction(doc, 'l1', at(6, 5), at(3, 0))).toEqual({ error: TALL })
  })

  it('changes nothing when it refuses', () => {
    const doc = house()
    const before = JSON.stringify(doc)
    moveJunction(doc, 'ground', at(0, 0), at(13, 0))
    moveJunction(doc, 'ground', at(0, 0), at(4, 0))
    expect(JSON.stringify(doc)).toBe(before)
  })
})

describe('moveJunction: nothing to do', () => {
  it('gives the same doc back for the same point', () => {
    const doc = house()
    const result = moveJunction(doc, 'ground', at(0, 0), at(0, 0))
    expect('doc' in result && result.doc).toBe(doc)
  })

  it('says so when no wall of the level ends at the point', () => {
    expect(moveJunction(house(), 'ground', at(2, 0), at(2, 1))).toEqual({ error: NO_WALL })
    expect(moveJunction(house(), 'l1', at(0, 0), at(1, 1))).toEqual({ error: NO_WALL })
  })
})

describe('moveJunction: levels and tall walls', () => {
  it('moves a tall wall with its height fields, on its own level', () => {
    const doc = twoLevels(docWith({ t: [0, 0, 4, 0], h: [0, 5, 4, 5] }))
    doc.walls.t.heightTo = 'l1'
    doc.walls.h.height = 4.5
    const after = moved(doc, at(4, 0), at(4, 3))
    expect(after.walls.t).toMatchObject({ levelId: 'ground', a: at(0, 0), b: at(4, 3), heightTo: 'l1' })
    expect(moved(doc, at(4, 5), at(4, 7)).walls.h).toMatchObject({ levelId: 'ground', b: at(4, 7), height: 4.5 })
    // It is the ground's wall: asked on level 1 there is nothing to move.
    expect(moveJunction(doc, 'l1', at(4, 0), at(4, 3))).toEqual({ error: NO_WALL })
  })

  it('splits the walls of a level a tall wall rises into, as drawing it there would', () => {
    const doc = twoLevels(docWith({ t: [0, 0, 4, 0], u: [8, -2, 8, 2] }))
    doc.walls.t.heightTo = 'l1'
    doc.walls.u.levelId = 'l1'
    // t's end lands on the middle of u upstairs: u is split there, the tall wall stays one piece.
    const after = moved(doc, at(4, 0), at(8, 0))
    expect(shapes(after, 'l1')).toEqual(shapes(docWith({ u: [8, -2, 8, 0], v: [8, 0, 8, 2] })))
    expect(after.walls.t).toMatchObject({ b: at(8, 0), heightTo: 'l1' })
  })

  it('leaves the walls of other levels where they are, even at the same point', () => {
    const doc = twoLevels(docWith({ g: [0, 0, 4, 0], u: [0, 0, 0, 4] }))
    doc.walls.u.levelId = 'l1'
    const after = moved(doc, at(0, 0), at(-1, 0))
    expect(after.walls.g.a).toEqual(at(-1, 0))
    expect(after.walls.u).toBe(doc.walls.u)
    expect(moved(doc, at(0, 0), at(-1, 0), 'l1').walls.g).toBe(doc.walls.g)
  })
})

describe('moveJunction: the walls left behind', () => {
  it('heals a joint a moved wall left, even one of another level', () => {
    // Two ground walls drawn end to end under an upstairs wall; the upstairs wall moves away.
    const doc = twoLevels(docWith({ g1: [0, 0, 4, 0], g2: [4, 0, 8, 0], u: [4, 0, 4, 3] }))
    doc.walls.u.levelId = 'l1'
    const after = moved(doc, at(4, 0), at(5, 0), 'l1')
    expect(shapes(after, 'ground')).toEqual(['0,0 8,0'])
    expect(shapes(after, 'l1')).toEqual(['5,0 4,3'])
  })

  /** Two ground arcs of one radius-2 circle about the origin meeting at (2, 0), under an upstairs wall from there. */
  function arcsUnder(start: Vec2, end: Vec2, bulge: number): HouseDoc {
    const doc = twoLevels(docWith({ g1: [start.x, start.z, 2, 0], g2: [2, 0, end.x, end.z], u: [2, 0, 4, 0] }))
    doc.walls.g1.bulge = bulge
    doc.walls.g2.bulge = bulge
    doc.walls.u.levelId = 'l1'
    return doc
  }

  it('leaves two arcs apart when together they would sweep more than a half circle', () => {
    // Two 120° arcs: as one they would be 240°, a bulge of 3 on a half-chord of 1.73.
    const doc = arcsUnder(at(-1, -Math.sqrt(3)), at(-1, Math.sqrt(3)), 1)
    const after = moved(doc, at(2, 0), at(3, 0), 'l1')
    const ground = Object.values(after.walls).filter((w) => w.levelId === 'ground')
    expect(ground.map((w) => w.id).sort()).toEqual(['g1', 'g2'])
    for (const wall of ground) expect(Math.abs(wall.bulge)).toBeLessThanOrEqual(Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z) / 2 + 1e-9)
  })

  it('still heals two arcs that together make a half circle', () => {
    // Two 90° arcs, (0, -2) to (2, 0) to (0, 2): one half circle, its bulge its half-chord.
    const doc = arcsUnder(at(0, -2), at(0, 2), 2 - Math.SQRT2)
    const after = moved(doc, at(2, 0), at(3, 0), 'l1')
    const ground = Object.values(after.walls).filter((w) => w.levelId === 'ground')
    expect(ground).toHaveLength(1)
    expect(ground[0]).toMatchObject({ a: at(0, -2), b: at(0, 2) })
    expect(ground[0].bulge).toBeCloseTo(2, 9)
  })

  it('does not rename the walls at the far end of a moved wall, which it takes again', () => {
    const doc = docWith({ left: [0, 0, 4, 0], right: [4, 0, 8, 0], stem: [4, 0, 4, 4] })
    const after = moved(doc, at(4, 4), at(5, 4))
    expect(after.walls.left).toBe(doc.walls.left)
    expect(after.walls.right).toBe(doc.walls.right)
    expect(after.walls.stem.b).toEqual(at(5, 4))
  })
})

describe('moveJunction: one change', () => {
  it('writes walls, openings and attached shapes only, leaves the given doc alone, and is one commit', () => {
    const doc = addOpening(house(), 'd', 'n', 2)
    doc.floors.f = { id: 'f', levelId: 'ground', nodes: [at(0, 0), at(4, 0), at(4, 3)], height: 0, finish: { kind: 'oak', color: 'sand' }, sideFinish: { kind: 'plaster', color: 'chalk' } }
    const before = JSON.stringify(doc)
    const after = moved(doc, at(0, 0), at(-1, -1))
    expect(JSON.stringify(doc)).toBe(before)
    for (const key of Object.keys(doc) as (keyof HouseDoc)[]) {
      if (key !== 'walls' && key !== 'openings' && key !== 'shapes') expect(after[key]).toBe(doc[key])
    }

    useHouse.getState().load(doc)
    useHouse.getState().commit('Move wall point', (draft) => {
      draft.walls = after.walls
      draft.openings = after.openings
    })
    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Move wall point'])
    expect(useHouse.getState().doc.walls.n.a).toEqual(at(-1, -1))
    useHouse.getState().undo()
    expect(useHouse.getState().doc).toEqual(doc)
  })
})

describe('selectedJunctions', () => {
  it('gives one point for a corner that two selected walls share', () => {
    const found = selectedJunctions(house(), 'ground', ['n', 'w'])
    expect(found.map(({ point, wallIds }) => [point.x, point.z, wallIds])).toEqual([
      [0, 0, ['n', 'w']],
      [4, 0, ['n']],
      [0, 3, ['w']],
    ])
  })

  it('leaves out walls of another level, and ids that are no walls', () => {
    const doc = twoLevels(house())
    doc.walls.u = { ...structuredClone(doc.walls.n), id: 'u', levelId: 'l1' }
    expect(selectedJunctions(doc, 'ground', ['u', 'gone'])).toEqual([])
    expect(selectedJunctions(doc, 'l1', ['u', 'n'])).toHaveLength(2)
  })

  it('treats ends within a millimetre as one point', () => {
    const doc = docWith({ a: [0, 0, 4, 0], b: [0.0005, 0, 0, 3] })
    const found = selectedJunctions(doc, 'ground', ['a', 'b'])
    expect(found.find(({ wallIds }) => wallIds.length === 2)?.wallIds).toEqual(['a', 'b'])
    expect(found).toHaveLength(3)
  })
})

describe('what the ghost shows', () => {
  it('stands the moved walls at the new point even where the move is refused', () => {
    const doc = house()
    const ghost = movedWalls(doc, 'ground', at(0, 0), at(13, 0))
    expect(ghost.map(({ id, a, b }) => [id, a, b])).toEqual([
      ['n', at(13, 0), at(4, 0)],
      ['w', at(0, 3), at(13, 0)],
    ])
    expect(doc.walls.n.a).toEqual(at(0, 0))
  })

  it('labels the moved walls with their new lengths', () => {
    const walls = Object.values(docWith({ a: [0, 0, 4.5, 0], b: [0, 0, 0, 3] }).walls)
    expect(junctionLabel(walls)).toBe('4.5 m · 3 m')
    // Along an arc, not along the chord.
    walls[0].bulge = 2.25
    expect(junctionLabel(walls)).toBe('7.07 m · 3 m')
  })
})
