// v55: what a change of stairs or railings leaves as it was keeps its objects (untouched.ts), and what is kept by the other lists
// may not read those two.
import { beforeEach, describe, expect, it } from 'vitest'
import { bigHouse } from '../dev/bigHouse'
import { levelRuns } from '../features/finishes/levelRuns'
import { floorWallBodies, floorWallBodiesKey, throughWallBodiesKey } from '../features/floors/besideWalls'
import { drawnOf, floorCuts, levelSlabOutlines, patchSlabs } from '../features/floors/fit'
import { glassRoom, slabOutline, tallInto } from '../features/floors/slab'
import { cornerCuts, openCornerEnds } from '../features/openings/corner'
import { openingLine } from '../features/openings/runLine'
import { carriersOn, holesOn } from '../features/openings/runs'
import { standingProblems } from '../features/openings/stand'
import { roofCuts } from '../features/roofs/roofCuts'
import { newRoof } from '../features/roofs/room'
import { freeAtTop, wallBands } from '../features/walls/joins'
import { skinSide } from '../features/walls/thickness'
import { roomsFor } from '../features/walls/useRooms'
import { addOpening, at, docWith } from '../features/walls/testDocs'
import { DEFAULT_FINISH } from './finishes'
import { useHouse } from './store'
import type { HouseDoc, Railing, Stair } from './types'
import { houseView } from './view'

const stair = (id: string, x: number): Stair => ({ id, levelId: 'ground', at: at(x, 0), dir: 0, width: 0.9, finish: DEFAULT_FINISH.stair() })
const railing = (id: string, x: number): Railing => ({ id, levelId: 'ground', nodes: [at(x, 4), at(x + 2, 4)], kind: 'bars', height: 1, finish: { kind: 'painted', color: '#ffffff' } })

function house(): HouseDoc {
  const doc = addOpening(docWith({ a: [0, -3, 6, -3], b: [6, -3, 6, 5] }), 'd', 'a', 3)
  for (const one of [stair('s', 0), stair('t', 8)]) doc.stairs[one.id] = one
  for (const one of [railing('r', 0), railing('q', 8)]) doc.railings[one.id] = one
  return doc
}

const store = () => useHouse.getState()
const REST = ['levels', 'walls', 'openings', 'floors', 'roofs', 'columns', 'voids', 'rooms', 'shapes', 'repeats', 'furniture', 'site'] as const

describe('a change of stairs or railings', () => {
  beforeEach(() => store().load(house()))

  it('leaves every other list, and every other stair, the object it was', () => {
    const before = store().doc
    store().commit('Edit stair', (d) => void (d.stairs.s.width = 1.2))
    const after = store().doc
    expect(after.stairs.s).toEqual({ ...before.stairs.s, width: 1.2 })
    expect(after.stairs.s).not.toBe(before.stairs.s)
    expect(after.stairs.t).toBe(before.stairs.t)
    for (const list of [...REST, 'railings'] as const) expect(after[list], list).toBe(before[list])
  })

  it('does so for both at once, and for one more or one less', () => {
    const before = store().doc
    store().commit('Swap', (d) => {
      delete d.stairs.s
      d.railings.new = railing('new', 12)
    })
    const after = store().doc
    expect(Object.keys(after.stairs)).toEqual(['t'])
    expect(Object.keys(after.railings)).toEqual(['r', 'q', 'new'])
    expect(after.railings.r).toBe(before.railings.r)
    expect(after.walls).toBe(before.walls)
  })

  it('makes everything new when anything else changed too', () => {
    const before = store().doc
    store().commit('Both', (d) => {
      d.stairs.s.width = 1.2
      d.walls.a.thickness = 0.3
    })
    const after = store().doc
    for (const list of ['levels', 'walls', 'openings', 'floors', 'railings'] as const) expect(after[list], list).not.toBe(before[list])
    expect(after.walls.b).not.toBe(before.walls.b)
    expect(after.stairs.t).not.toBe(before.stairs.t)
  })

  it('keeps no object the change itself still holds', () => {
    let held!: Stair
    store().commit('Edit stair', (d) => {
      held = d.stairs.s
      held.width = 1.2
    })
    held.width = 9
    expect(store().doc.stairs.s.width).toBe(1.2)
  })

  it('is undone and done again by the very houses it went between', () => {
    const before = store().doc
    store().commit('Edit stair', (d) => void (d.stairs.s.width = 1.2))
    const after = store().doc
    store().undo()
    expect(store().doc).toBe(before)
    store().redo()
    expect(store().doc).toBe(after)
  })

  it('after any other change is undone to an equal house, not the very one', () => {
    const before = store().doc
    store().commit('Edit wall', (d) => void (d.walls.a.thickness = 0.3))
    store().undo()
    expect(store().doc).toEqual(before)
    expect(store().doc).not.toBe(before)
    expect(store().doc.walls.b).not.toBe(before.walls.b)
  })

  it('are let go of together by the next other change, and still share their lists', () => {
    const was = [store().doc]
    for (const width of [1, 1.1, 1.2]) {
      store().commit('Edit stair', (d) => void (d.stairs.s.width = width))
      was.push(store().doc)
    }
    const held = () => store().past.map((step) => step.doc)
    held().forEach((doc, i) => expect(doc).toBe(was[i]))
    store().commit('Edit wall', (d) => void (d.walls.a.thickness = 0.3))
    const kept = held()
    expect(kept).toEqual(was)
    kept.forEach((doc, i) => expect(doc).not.toBe(was[i]))
    for (const doc of kept) {
      for (const list of [...REST, 'railings'] as const) expect(doc[list], list).toBe(kept[0][list])
      expect(doc.stairs.t).toBe(kept[0].stairs.t)
    }
    expect(kept[0].walls).not.toBe(was[0].walls)
    // Those from before are not touched again.
    store().commit('Edit wall', (d) => void (d.walls.a.thickness = 0.4))
    kept.forEach((doc, i) => expect(held()[i]).toBe(doc))
  })

  it('cannot write to a house that is published', () => {
    expect(() => void (store().doc.stairs.s.width = 2)).toThrow()
    expect(() => void (store().doc.walls.a.a.x = 2)).toThrow()
  })
})

describe('the same with a repeat, in the house as shown', () => {
  beforeEach(() => {
    const doc = house()
    doc.repeats.row = { id: 'row', members: [{ kind: 'wall', id: 'a' }, { kind: 'stair', id: 't' }], along: { x: 0, y: 0, z: -4 }, count: 3 }
    store().load(doc)
  })

  it('leaves the other lists and the copies the objects they were', () => {
    const before = houseView(store().doc)
    expect(Object.keys(before.walls)).toHaveLength(4)
    store().commit('Edit stair', (d) => void (d.stairs.s.width = 1.2))
    const after = houseView(store().doc)
    for (const list of [...REST, 'railings'] as const) expect(after[list], list).toBe(before[list])
    for (const id of Object.keys(before.stairs)) expect(after.stairs[id] === before.stairs[id], id).toBe(id !== 's')
  })

  it('does so with a follower, whose change reads the house while it is made', () => {
    const doc = structuredClone(store().doc)
    doc.floors.f = { id: 'f', levelId: 'ground', nodes: [at(-6, 0), at(-2, 0), at(-2, 4), at(-6, 4)], height: 0, finish: DEFAULT_FINISH.floor(), sideFinish: DEFAULT_FINISH.wall() }
    doc.followers = { F: { id: 'F', source: 'f', pair: 'floor-facade', setIn: 0 } }
    store().load(doc)
    store().commit('Settle', (d) => void (d.floors.f.nodes[0] = at(-6.5, 0)))
    const before = houseView(store().doc)
    expect(Object.values(before.railings).some((r) => r.follower)).toBe(true)
    store().commit('Edit stair', (d) => {
      houseView(d)
      d.stairs.s.width = 1.2
    })
    const after = houseView(store().doc)
    for (const list of [...REST, 'railings'] as const) expect(after[list], list).toBe(before[list])
  })

  it('makes the copies of a stair that changed again', () => {
    houseView(store().doc)
    store().commit('Edit stair', (d) => void (d.stairs.t.width = 1.2))
    const widths = Object.values(houseView(store().doc).stairs).map((s) => s.width)
    expect(widths.sort()).toEqual([0.9, 1.2, 1.2, 1.2])
  })

  it('makes everything new after another change', () => {
    const before = houseView(store().doc)
    store().commit('Edit wall', (d) => void (d.walls.b.thickness = 0.3))
    const after = houseView(store().doc)
    expect(after.walls).not.toBe(before.walls)
    expect(after.stairs).not.toBe(before.stairs)
  })
})

describe('the rooms of a level', () => {
  const closed = () => docWith({ a: [0, 0, 6, 0], b: [6, 0, 6, 5], c: [6, 5, 0, 5], d: [0, 5, 0, 0] })
  beforeEach(() => store().load(Object.assign(closed(), { stairs: { s: stair('s', 2) } })))

  it('are found without looking at a wall again after a change of a stair', () => {
    const rooms = roomsFor(store().doc)
    expect(rooms).toHaveLength(1)
    store().commit('Edit stair', (d) => void (d.stairs.s.width = 1.2))
    // Each list as a sealed box: the very same one is all that is asked.
    const looked: string[] = []
    const { walls, levels } = store().doc
    const watched = new Proxy(store().doc, { get: (of, list) => (looked.push(String(list)), of[list as 'walls']), ownKeys: () => expect.unreachable('copied the house') })
    expect(watched.walls).toBe(walls)
    expect(watched.levels).toBe(levels)
    expect(roomsFor(watched)).toBe(rooms)
    expect(new Set(looked)).toEqual(new Set(['walls', 'levels']))
  })

  it('follow the walls, in the middle of a change and after it', () => {
    const wide = (doc: HouseDoc) => Math.max(...roomsFor(doc)[0].polygon.map((p) => p.x))
    const seen: number[] = []
    store().commit('Move a wall, twice', (d) => {
      for (const x of [8, 9]) {
        d.walls.a.b = d.walls.b.a = at(x, 0)
        d.walls.b.b = d.walls.c.a = at(x, 5)
        seen.push(wide(d))
      }
    })
    expect([...seen, wide(store().doc)]).toEqual([8, 9, 9])
    store().undo()
    expect(wide(store().doc)).toBe(6)
  })
})

describe('what the walls, openings and rooms are drawn from', () => {
  // The scene keeps these by the walls, the openings and the levels alone (WallMeshes, OpeningMeshes, AutoFloors, runs.ts), or by
  // all of the house but the two (restOf).
  it('never looks at a stair or a railing', () => {
    const look = () => {
      throw new Error('looked at the stairs or the railings')
    }
    const big = bigHouse()
    for (const one of [stair('s', 0), stair('t', 8)]) big.stairs[one.id] = one
    for (const one of [railing('r', 0), railing('q', 8)]) big.railings[one.id] = one
    const upper = big.levels[1].id
    big.floors.on = { id: 'on', levelId: upper, nodes: [at(1, 1), at(3, 1), at(3, 3), at(1, 3)], height: 0, finish: DEFAULT_FINISH.floor(), sideFinish: DEFAULT_FINISH.wall() }
    big.floors.over = { ...structuredClone(big.floors.on), id: 'over', nodes: [at(2, 2), at(4, 2), at(4, 4), at(2, 4)] }
    big.roofs.flat = newRoof('flat', { nodes: [at(-1, -1), at(4, -1), at(4, 4), at(-1, 4)], bulges: [0, 0, 0, 0] }, { levelId: 'ground', style: 'flat', pitchDeg: 30, pitchDegB: 30, ridgeAlongFirstEdge: true, overhang: 0, baseOffset: 0, slabThickness: 0.2 })
    // Not in a copy of the house (`{ ...doc, walls }`), so a look at the copy's throws too.
    const doc = Object.defineProperties(big, { stairs: { enumerable: false, get: look }, railings: { enumerable: false, get: look } })
    for (const { id } of doc.levels) {
      wallBands(doc, id)
      for (const room of roomsFor(doc, id)) slabOutline(room.polygon, tallInto(doc, id), room.wallIds.map((wall) => doc.walls[wall]), glassRoom(doc, id, room))
    }
    for (const wall of Object.values(doc.walls)) skinSide(doc, wall)
    for (const opening of Object.values(doc.openings)) openingLine(doc, opening)
    openCornerEnds(doc)
    cornerCuts(doc)
    holesOn(doc)
    carriersOn(doc)
    expect(standingProblems(doc).size).toBe(0)
    expect(freeAtTop(doc).size).toBe(Object.keys(doc.walls).length)
    for (const { id } of doc.levels) {
      expect(levelRuns(doc, id).walls.key).not.toBe('')
      throughWallBodiesKey(doc, id)
    }
    expect(levelSlabOutlines(doc, upper).length).toBeGreaterThan(0)
    for (const floor of Object.values(doc.floors)) expect(drawnOf(doc, floor).length).toBeGreaterThan(2)
    expect(patchSlabs(doc, doc.floors.on).length).toBeGreaterThan(0)
    expect(floorCuts(doc, doc.floors.on).length).toBeGreaterThan(0)
    expect(roofCuts(doc, doc.roofs.flat).length).toBeGreaterThan(0)
  })
})

describe('what is kept by all of a house but its stairs and railings', () => {
  beforeEach(() => {
    const doc = house()
    doc.floors.f = { id: 'f', levelId: 'ground', nodes: [at(-6, 0), at(-2, 0), at(-2, 4), at(-6, 4)], height: 0, finish: DEFAULT_FINISH.floor(), sideFinish: DEFAULT_FINISH.wall() }
    doc.railings.body = { ...railing('body', 10), kind: 'solid' }
    store().load(doc)
  })
  const kept = () => {
    const { doc } = store()
    return [levelRuns(doc, 'ground'), freeAtTop(doc), drawnOf(doc, doc.floors.f)]
  }
  const bodies = () => floorWallBodiesKey(store().doc, 'ground')

  it('stays through changes of the two, their undo and the way back', () => {
    const was = kept()
    const same = () => kept().forEach((one, i) => expect(one).toBe(was[i]))
    store().commit('Edit stair', (d) => void (d.stairs.s.width = 1.2))
    same()
    store().commit('Edit railing', (d) => void (d.railings.r.height = 1.1))
    same()
    store().undo()
    store().undo()
    same()
    store().redo()
    same()
  })

  it('is new after any other change, though it was read in the middle of it', () => {
    const was = kept()
    store().commit('Move a wall', (d) => {
      levelRuns(d, 'ground')
      freeAtTop(d)
      d.walls.b.a = at(7, -3)
      drawnOf(d, d.floors.f)
      d.floors.f.nodes[0] = at(-7, 0)
    })
    const now = kept()
    now.forEach((one, i) => expect(one).not.toBe(was[i]))
    const { doc } = store()
    const anew = structuredClone(doc)
    expect(now).toEqual([levelRuns(anew, 'ground'), freeAtTop(anew), drawnOf(anew, anew.floors.f)])
    store().commit('Edit stair', (d) => void (d.stairs.s.width = 1.2))
    kept().forEach((one, i) => expect(one).toBe(now[i]))
    store().undo()
    store().undo()
    expect(kept()).toEqual(was)
  })

  it('does not hide a railing with a body, which stands among the walls', () => {
    const was = bodies()
    store().commit('Edit stair', (d) => void (d.stairs.s.width = 1.2))
    expect(bodies()).toBe(was)
    store().commit('Move it', (d) => void (d.railings.body.nodes = [at(10, 1), at(12, 1)]))
    const moved = bodies()
    expect(moved).not.toBe(was)
    expect(JSON.parse(moved)).toEqual(floorWallBodies(structuredClone(store().doc), 'ground'))
    store().commit('Take it away', (d) => void delete d.railings.body)
    expect(JSON.parse(bodies())).toHaveLength(JSON.parse(was).length - 1)
    store().undo()
    expect(bodies()).toBe(moved)
  })
})
