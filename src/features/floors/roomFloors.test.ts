// v49 (round 2 Q3, Q4; round 3 Q1, Q2): the Floor tool's Room mode floors a level over the rooms of the level below,
// each floor linked to its room (Room -> Floor): one room a click, or the whole level.
import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { pointInPolygon } from '../../core/geometry'
import '../../core/pick'
import { useHouse } from '../../core/store'
import type { FloorShape, HouseDoc, Vec2 } from '../../core/types'
import { partsOf } from '../follow/links'
import { sameRing } from '../follow/roomLink'
import type { Room } from '../walls/rooms'
import { at, docWith, wall, type Ends } from '../walls/testDocs'
import { roomsFor } from '../walls/useRooms'
import {
  ALL_FLOORED,
  ALREADY_FLOORED,
  commitFloorLinks,
  floorForRoom,
  GROUND_HAS_FLOORS,
  levelUnder,
  NO_LEVEL_BELOW,
  NO_ROOMS_BELOW,
  wholeLevelFloors,
  type FloorLinks,
  type NewFloorChoices,
} from './roomFloors'

const choices: NewFloorChoices = { material: 'tile', settings: { height: 0.4, sideFinish: DEFAULT_FINISH.wall() } }
const box = (x0: number, z0: number, x1: number, z1: number, tag: string): Record<string, Ends> => ({
  [`${tag}s`]: [x0, z0, x1, z0],
  [`${tag}e`]: [x1, z0, x1, z1],
  [`${tag}n`]: [x1, z1, x0, z1],
  [`${tag}w`]: [x0, z1, x0, z0],
})
const twoLevels = (doc: HouseDoc): HouseDoc => {
  doc.levels = [
    { id: 'ground', height: 3 },
    { id: 'l1', height: 3 },
  ]
  return doc
}
/** Two rooms sharing the wall p at x = 4, on the ground, under an empty l1. */
const pair = () => twoLevels(docWith({ s: [0, 0, 4, 0], s2: [4, 0, 8, 0], e: [8, 0, 8, 4], n2: [8, 4, 4, 4], n: [4, 4, 0, 4], w: [0, 4, 0, 0], p: [4, 0, 4, 4] }))
const roomAt = (doc: HouseDoc, p: Vec2, levelId = 'ground'): Room => {
  const room = roomsFor(doc, levelId).find((one) => pointInPolygon(p, one.polygon))
  expect(room).toBeDefined()
  return room!
}
const made = (result: FloorLinks | string): FloorLinks => {
  expect(result).not.toBeTypeOf('string')
  return result as FloorLinks
}
const ring = (nodes: Vec2[]) => ({ nodes, bulges: nodes.map(() => 0) })
const sits = (floor: FloorShape, nodes: Vec2[]) => sameRing({ nodes: floor.nodes, bulges: floor.nodes.map((_, i) => floor.bulges?.[i] ?? 0) }, ring(nodes))
const upstairs = (doc: HouseDoc, ends: Record<string, Ends>) => {
  for (const [id, one] of Object.entries(ends)) doc.walls[id] = { ...wall(id, one), levelId: 'l1' }
}

describe('v49: the level a Room mode floors over', () => {
  it('is the level directly below, its top this level\'s floor; none on the ground, nor under a level standing off it', () => {
    const doc = pair()
    expect(levelUnder(doc, 'l1')).toMatchObject({ id: 'ground' })
    expect(levelUnder(doc, 'ground')).toBe(GROUND_HAS_FLOORS)
    doc.levels[1] = { ...doc.levels[1], base: 1 }
    expect(levelUnder(doc, 'l1')).toBe(NO_LEVEL_BELOW)
    // Lifted clear of the ground's top: its floor would hang over the rooms, not on them.
    doc.levels[1] = { ...doc.levels[1], base: 7 }
    expect(levelUnder(doc, 'l1')).toBe(NO_LEVEL_BELOW)
    expect(floorForRoom(doc, 'l1', roomAt(doc, at(1, 1)), choices)).toBe(NO_LEVEL_BELOW)
    // Set where stacking would put it anyway: on it.
    doc.levels[1] = { ...doc.levels[1], base: 3.2 }
    expect(levelUnder(doc, 'l1')).toMatchObject({ id: 'ground' })
  })
})

describe("v49: Room mode's click on a room below", () => {
  it("floors it on this level, linked to the room, with the tool's finish at the level's floor", () => {
    const doc = pair()
    const linked = made(floorForRoom(doc, 'l1', roomAt(doc, at(1, 1)), choices))
    expect(linked.floors).toHaveLength(1)
    const [floor] = linked.floors
    expect(floor.levelId).toBe('l1')
    expect(floor.height).toBe(0)
    expect(floor.finish).toEqual(DEFAULT_FINISH.floor('tile'))
    expect(floor.sideFinish).toEqual(DEFAULT_FINISH.wall())
    expect(sits(floor, [at(0, 0), at(4, 0), at(4, 4), at(0, 4)])).toBe(true)
    const [follower] = linked.followers
    expect(follower).toMatchObject({ pair: 'room-floor', source: 'ground', id: floor.follower })
    expect(partsOf({ ...doc, floors: { [floor.id]: floor }, followers: { [follower.id]: follower } }, follower)).toEqual([floor])
  })

  it('is what the commit leaves, and follows the room after', () => {
    const doc = pair()
    const linked = made(floorForRoom(doc, 'l1', roomAt(doc, at(1, 1)), choices))
    useHouse.getState().load(doc)
    commitFloorLinks('Floor over room', linked)
    const after = useHouse.getState().doc
    expect(after.floors[linked.floors[0].id]).toEqual(linked.floors[0])
    useHouse.getState().commit('Move wall', (draft) => {
      draft.walls.w = { ...draft.walls.w, a: at(-1, 4), b: at(-1, 0) }
      draft.walls.s = { ...draft.walls.s, a: at(-1, 0) }
      draft.walls.n = { ...draft.walls.n, b: at(-1, 4) }
    })
    expect(sits(useHouse.getState().doc.floors[linked.floors[0].id], [at(-1, 0), at(4, 0), at(4, 4), at(-1, 4)])).toBe(true)
  })

  it('takes a round room with its curve', () => {
    const doc = twoLevels(docWith({ a: [0, 0, 4, 0], b: [4, 0, 0, 0] }))
    doc.walls.a = { ...doc.walls.a, bulge: 1 }
    doc.walls.b = { ...doc.walls.b, bulge: 1 }
    const linked = made(floorForRoom(doc, 'l1', roomsFor(doc, 'ground')[0], choices))
    expect(linked.floors[0].nodes).toHaveLength(2)
    expect(linked.floors[0].bulges?.every((bulge) => Math.abs(bulge) === 1)).toBe(true)
  })

  it('is refused where this level already has a floor over it: a room of its own, a drawn floor', () => {
    const doc = pair()
    upstairs(doc, box(0, 0, 4, 4, 'u'))
    expect(floorForRoom(doc, 'l1', roomAt(doc, at(1, 1)), choices)).toBe(ALREADY_FLOORED)
    expect(floorForRoom(doc, 'l1', roomAt(doc, at(5, 1)), choices)).not.toBeTypeOf('string')
    const drawn = pair()
    drawn.floors.f = { id: 'f', levelId: 'l1', nodes: [at(4, 0), at(8, 0), at(8, 4), at(4, 4)], finish: DEFAULT_FINISH.floor('oak'), height: 0, sideFinish: DEFAULT_FINISH.wall() }
    expect(floorForRoom(drawn, 'l1', roomAt(drawn, at(5, 1)), choices)).toBe(ALREADY_FLOORED)
    expect(floorForRoom(drawn, 'l1', roomAt(drawn, at(1, 1)), choices)).not.toBeTypeOf('string')
  })

  it('is refused on the ground', () => {
    const doc = pair()
    expect(floorForRoom(doc, 'ground', roomAt(doc, at(1, 1)), choices)).toBe(GROUND_HAS_FLOORS)
  })
})

describe('v49: Whole level for floors', () => {
  it('floors rooms sharing a wall as one floor, linked to the walls round them', () => {
    const doc = pair()
    const linked = made(wholeLevelFloors(doc, 'l1', choices))
    expect(linked.floors).toHaveLength(1)
    expect(sits(linked.floors[0], [at(0, 0), at(8, 0), at(8, 4), at(0, 4)])).toBe(true)
    const follower = linked.followers[0]
    expect(follower.pair === 'room-floor' && follower.room.map((one) => one.id)).not.toContain('p')
  })

  it('floors groups apart one each, leaving out what this level already covers; a second press floors only what is new', () => {
    const doc = twoLevels(docWith({ ...box(0, 0, 4, 4, 'a'), ...box(6, 0, 10, 4, 'b'), ...box(12, 0, 16, 4, 'c') }))
    upstairs(doc, box(12, 0, 16, 4, 'u'))
    const linked = made(wholeLevelFloors(doc, 'l1', choices))
    expect(linked.floors).toHaveLength(2)
    useHouse.getState().load(doc)
    commitFloorLinks('Floor whole level', linked)
    expect(wholeLevelFloors(useHouse.getState().doc, 'l1', choices)).toBe(ALL_FLOORED)
  })

  it('leaves a court under a void of this level open to the sky', () => {
    const doc = twoLevels(docWith({ ...box(0, 0, 4, 4, 'a'), ...box(6, 0, 10, 4, 'b') }))
    doc.voids.v = { id: 'v', levelId: 'l1', nodes: [at(6, 0), at(10, 0), at(10, 4), at(6, 4)], railing: false, railingFinish: DEFAULT_FINISH.steel() }
    const linked = made(wholeLevelFloors(doc, 'l1', choices))
    expect(linked.floors).toHaveLength(1)
    expect(sits(linked.floors[0], [at(0, 0), at(4, 0), at(4, 4), at(0, 4)])).toBe(true)
  })

  it('says why it floors nothing', () => {
    expect(wholeLevelFloors(pair(), 'ground', choices)).toBe(GROUND_HAS_FLOORS)
    expect(wholeLevelFloors(twoLevels(docWith({})), 'l1', choices)).toBe(NO_ROOMS_BELOW)
  })
})
