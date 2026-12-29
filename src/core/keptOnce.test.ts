// v56: what every wall, window and room of a published house asks for is worked out once for that house: the heights of its storeys, how
// its walls join at each height, and which finish lies in which room. The cuts between two slabs and what is left of a wall's rest are
// kept by the outlines they are worked out from. After any change all of it is what a copy never asked before gives.
import { beforeEach, expect, it, vi } from 'vitest'
import { wallRests } from '../features/floors/besideWalls'
import { roomSlabCuts } from '../features/floors/fit'
import { roomFinishFor } from '../features/rooms/roomFinish'
import { freeAtTop, wallBands } from '../features/walls/joins'
import { wall } from '../features/walls/testDocs'
import { roomsFor } from '../features/walls/useRooms'
import { emptyDoc } from './doc'
import { DEFAULT_FINISH } from './finishes'
import { levelBase, levelTop, stackTop, wallTop } from './levels'
import { useHouse } from './store'
import type { HouseDoc, RoomFinish, Vec2 } from './types'
import { isPublishedList } from './untouched'
import { houseView } from './view'

const pin = (id: string, levelId: string, x: number, z: number): RoomFinish => ({ id, levelId, at: { x, z }, floor: DEFAULT_FINISH.floor(), ceiling: DEFAULT_FINISH.wall() })

/** Three storeys of two rooms side by side, a finish pinned in one on each of the first two. */
function house(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'up', height: 2.8 }, { id: 'top', height: 2.6 })
  const lines = { n: [0, 0, 8, 0], e: [8, 0, 8, 5], s: [8, 5, 0, 5], w: [0, 5, 0, 0], mid: [4, 0, 4, 5] } as const
  for (const { id: levelId } of doc.levels) for (const [name, line] of Object.entries(lines)) doc.walls[`${levelId}-${name}`] = { ...wall(`${levelId}-${name}`, [...line]), levelId }
  doc.rooms.a = pin('a', 'ground', 2, 2)
  doc.rooms.b = pin('b', 'up', 6, 2)
  return doc
}

const store = () => useHouse.getState()
const read = (doc: HouseDoc) =>
  JSON.stringify({
    heights: doc.levels.map(({ id }) => [levelBase(doc, id), levelTop(doc, id)]),
    unknown: levelBase(doc, 'none'),
    stack: stackTop(doc),
    tops: Object.values(doc.walls).map((one) => wallTop(doc, one)),
    bands: doc.levels.map(({ id }) => [...wallBands(doc, id)]),
    free: [...freeAtTop(doc)],
    pinned: doc.levels.map(({ id }) => roomsFor(doc, id).map((room) => roomFinishFor(doc, id, room)?.id ?? null)),
    cuts: doc.levels.map(({ id }) => {
      const rooms = roomsFor(doc, id).map(({ polygon }) => ({ polygon, slab: polygon.map((p) => ({ x: p.x * 1.01, z: p.z * 1.01 })) }))
      return rooms.map((_, i) => roomSlabCuts(rooms, i))
    }),
  })

beforeEach(() => store().load(house()))

it('is what a copy never asked before gives, whatever of the house changed', () => {
  const steps: [what: string, step: (d: HouseDoc) => void][] = [
    ['a wall moved', (d) => void ((d.walls['up-mid'].a.x = 5), (d.walls['up-mid'].b.x = 5))],
    ['one end of it', (d) => void (d.walls['up-mid'].a.x = 4.5)],
    ['thicker', (d) => void (d.walls['up-n'].thickness = 0.4)],
    ['off its line', (d) => void (d.walls['up-n'].offset = 0.05)],
    ['bent', (d) => void (d.walls['top-e'].bulge = 0.6)],
    ['tall, in metres', (d) => void (d.walls['ground-e'].height = 5)],
    ['tall, to a storey', (d) => void (d.walls['ground-w'].heightTo = 'top')],
    ['low', (d) => void (d.walls['ground-mid'].low = 1.2)],
    ['on a platform', (d) => void (d.walls['ground-s'].base = 0.4)],
    ['on another storey', (d) => void (d.walls['top-mid'].levelId = 'up')],
    ['gone', (d) => void delete d.walls['ground-mid']],
    ['one more', (d) => void (d.walls.more = { ...wall('more', [0, 2.5, 8, 2.5]), levelId: 'top' })],
    ['the ground storey higher', (d) => void (d.levels[0].height = 3.4)],
    ['the top one lower', (d) => void (d.levels[2].height = 2.4)],
    ['a storey at a height of its own', (d) => void (d.levels[1].base = 2)],
    ['a storey more', (d) => void d.levels.push({ id: 'roof', height: 3 })],
    ['a finish moved to the room beside', (d) => void (d.rooms.b.at = { x: 1, z: 2 })],
    ['to another storey', (d) => void (d.rooms.b.levelId = 'top')],
    ['a second one in its room, after it', (d) => void (d.rooms.c = pin('c', 'top', 2, 1))],
    ['the first of the two gone', (d) => void delete d.rooms.b],
    ['one where no room is', (d) => void (d.rooms.d = pin('d', 'up', 30, 30))],
    // Of these none of it is read, and the first two leave the lists of walls and storeys the ones they were.
    ['a railing', (d) => void (d.railings.r = { id: 'r', levelId: 'up', nodes: [{ x: 1, z: 1 }, { x: 3, z: 1 }], kind: 'solid', height: 1, finish: DEFAULT_FINISH.steel() })],
    ['a stair', (d) => void (d.stairs.s = { id: 's', levelId: 'ground', at: { x: 6, z: 4 }, dir: 3, width: 0.9, finish: DEFAULT_FINISH.stair() })],
    ['a wall hidden and locked', (d) => void Object.assign(d.walls['up-e'], { hidden: true, locked: true })],
  ]
  const seen = new Set<string>()
  const held = (what: string) => {
    const { doc } = store()
    const now = read(doc)
    expect(now, what).toBe(read(structuredClone(doc)))
    // Asked again, of what is kept.
    expect(read(doc), what).toBe(now)
    seen.add(now)
  }
  held('loaded')
  for (const [what, step] of steps) {
    store().commit(what, step)
    held(what)
  }
  // Five of them change none of it: the last three, a finish after the one its room wears, and one where no room is.
  expect(seen.size).toBe(steps.length + 1 - 5)
  for (const [what] of steps) {
    store().undo()
    held(`undone: ${what}`)
  }
  store().redo()
  held('one done again')
  store().load(house())
  held('loaded again')
})

it('is worked out for the copies of a repeat too', () => {
  store().commit('three times', (d) => void (d.repeats.r = { id: 'r', members: [{ kind: 'wall', id: 'up-mid' }], along: { x: 1, y: 0, z: 0 }, count: 3 }))
  const alone = read(houseView(store().doc))
  expect(Object.keys(houseView(store().doc).walls).length).toBe(Object.keys(store().doc.walls).length + 2)
  expect(alone).toBe(read(structuredClone(houseView(store().doc))))
  store().commit('further apart', (d) => void (d.repeats.r.along.x = 1.2))
  expect(read(houseView(store().doc))).toBe(read(structuredClone(houseView(store().doc))))
  expect(read(houseView(store().doc))).not.toBe(alone)
})

it('is not given for a copy with other walls or storeys, nor to one a change is being made in', () => {
  const { doc } = store()
  const [before, walls] = [read(doc), { ...doc.walls, 'up-mid': { ...doc.walls['up-mid'], a: { x: 5, z: 0 } } }]
  const levels = doc.levels.map((level) => ({ ...level, height: level.height + 0.3 }))
  for (const copy of [{ ...doc, walls }, { ...doc, levels }, { ...doc, walls, levels }]) {
    expect(read(copy)).not.toBe(before)
    expect(read(copy)).toBe(read(structuredClone(copy)))
  }
  // A copy's walls written to between two questions, its storeys those of the published house.
  const copy = { ...doc, walls: structuredClone(doc.walls) }
  const joins = (of: HouseDoc) => JSON.stringify([...wallBands(of, 'up')])
  expect(joins(copy)).toBe(joins(doc))
  copy.walls['up-e'].a.x = 7
  expect(joins(copy)).toBe(joins(structuredClone(copy)))
  expect(joins(copy)).not.toBe(joins(doc))
  // The published walls under the storeys of the house after it, and back.
  store().commit('higher', (d) => void (d.levels[0].height = 3.4))
  const mixed = { ...store().doc, walls: doc.walls }
  expect(isPublishedList(mixed.walls) && isPublishedList(mixed.levels)).toBe(true)
  expect(read(mixed)).toBe(read(structuredClone(mixed)))
  expect(read(doc)).toBe(before)
  store().commit('twice', (d) => {
    const first = read(d)
    d.levels[0].height = 3
    d.rooms.a.at = { x: 6, z: 2 }
    d.walls['up-mid'].a.x = 5
    expect(read(d)).not.toBe(first)
    expect(read(d)).toBe(read(structuredClone(d)))
  })
})

it('gives a room the first finish pinned in it', () => {
  store().commit('three in one room', (d) => void ((d.rooms = { z: pin('z', 'ground', 6, 1), ...d.rooms, y: pin('y', 'ground', 1, 1), b: pin('b', 'ground', 7, 4) })))
  const { doc } = store()
  const ids = roomsFor(doc, 'ground').map((room) => [Math.min(...room.polygon.map(({ x }) => x)), roomFinishFor(doc, 'ground', room)?.id])
  expect(Object.fromEntries(ids)).toEqual({ 0: 'a', 4: 'z' })
})

it('cuts two rooms\' slabs where they meet as a clipper that never cut any before does', async () => {
  const room = (x0: number, z0: number, x1: number, z1: number) => {
    const ring = (by: number): Vec2[] => [{ x: x0 - by, z: z0 - by }, { x: x1 + by, z: z0 - by }, { x: x1 + by, z: z1 + by }, { x: x0 - by, z: z1 + by }]
    return { polygon: ring(0), slab: ring(0.1) }
  }
  // The same first room beside others, and others beside the same second.
  const pairs = [4, 5, 6].flatMap((z) => [0, 1, 2].map((x) => [room(x, 0, 4, 5), room(4, 1, 8, z)]))
  const [first, again] = [pairs, pairs].map((all) => all.map((rooms) => roomSlabCuts(rooms, 1)))
  expect(again).toEqual(first)
  expect(new Set(first.map((cuts) => JSON.stringify(cuts))).size).toBe(pairs.length)
  for (const [i, rooms] of pairs.entries()) {
    vi.resetModules()
    const anew = await import('../features/floors/fit')
    expect(first[i], `pair ${i}`).toEqual(anew.roomSlabCuts(rooms, 1))
  }
})

it("leaves of a wall's rest what a house never asked before leaves, whatever by it changed", async () => {
  const steps: [what: string, step: (d: HouseDoc) => void][] = [
    ['a wall outside, on nothing', (d) => void (d.walls.out = { ...wall('out', [10, 1, 13, 1]), levelId: 'up' })],
    ['a floor under half of it', (d) => void (d.floors.f = { id: 'f', levelId: 'up', nodes: [{ x: 9, z: 0 }, { x: 11, z: 0 }, { x: 11, z: 3 }, { x: 9, z: 3 }], height: 0, finish: DEFAULT_FINISH.floor(), sideFinish: DEFAULT_FINISH.wall() })],
    ['the floor longer', (d) => void ((d.floors.f.nodes[1].x = 12), (d.floors.f.nodes[2].x = 12))],
    ['the wall thicker', (d) => void (d.walls.out.thickness = 0.4)],
    ['the floor of glass', (d) => void (d.floors.f.finish = { ...d.floors.f.finish, kind: 'glass' })],
    ['a wall from below up through it', (d) => void (d.walls.post = { ...wall('post', [12, -1, 12, 3]), height: 5 })],
    ['a hole along a wall', (d) => void (d.voids.v = { id: 'v', levelId: 'up', nodes: [{ x: 1, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 2 }, { x: 1, z: 2 }], railing: false, railingFinish: DEFAULT_FINISH.steel() })],
    ['the hole wider', (d) => void (d.voids.v.nodes[1].x = 3.5)],
    ['a room with a glass floor', (d) => void (d.rooms.b.floor = { ...d.rooms.b.floor, kind: 'glass' })],
    ['no hole', (d) => void delete d.voids.v],
  ]
  const seen = new Set<string>()
  for (const [what, step] of steps) {
    store().commit(what, step)
    const now = JSON.stringify([...wallRests(store().doc)])
    vi.resetModules()
    const anew = await import('../features/floors/besideWalls')
    expect(now, what).toBe(JSON.stringify([...anew.wallRests(structuredClone(store().doc))]))
    seen.add(now)
  }
  expect(seen.size).toBe(steps.length - 1)
  // Over a floor of glass, which fills nothing, the wall's rest is whole again as at first.
}, 30000)
