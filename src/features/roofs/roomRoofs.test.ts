// v49 (round 2 Q1, Q2, Q4; round 3 Q1, Q2): the Roof tool's Room mode makes roofs linked to what they roof: a room,
// a drawn floor no room holds, the whole level; Follow room links a roof already sitting on a room.
import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { pointInPolygon } from '../../core/geometry'
import '../../core/pick'
import { useHouse } from '../../core/store'
import type { FloorShape, Follower, HouseDoc, RoofShape, RoofStyle, Vec2 } from '../../core/types'
import { derive } from '../follow/derive'
import { setFollow, unlink } from '../follow/followEdit'
import { partsOf } from '../follow/links'
import { newFollower } from '../follow/pairs'
import { linkTo, sameRing } from '../follow/roomLink'
import { settleFollowers } from '../follow/settle'
import { healJoints, placeWall } from '../walls/place'
import type { Room } from '../walls/rooms'
import { at, docWith, wall, type Ends } from '../walls/testDocs'
import { roomsFor } from '../walls/useRooms'
import { newDormer, withDormer } from './dormerEdit'
import { newRoof, roofOutlineOfRoom } from './room'
import { ALREADY_ROOFED, commitLinked, followRoomFor, roofForFloor, roofForRoom, roofGroups, roofsOver, type Linked } from './roomRoofs'
import { toolChoices } from './toolChoices'
import type { NewRoofChoices } from './room'

/** A roof over every group of the storey, which one click each makes since v57. */
const wholeLevelRoofs = (doc: HouseDoc, choices: NewRoofChoices) => roofsOver(doc, roofGroups(doc, choices.levelId), choices)

const choices = (style: RoofStyle = 'flat', levelId = 'ground') => ({ ...toolChoices(), levelId, style })
/** A room's four walls, drawn anticlockwise and named by `tag`. */
const box = (x0: number, z0: number, x1: number, z1: number, tag: string): Record<string, Ends> => ({
  [`${tag}s`]: [x0, z0, x1, z0],
  [`${tag}e`]: [x1, z0, x1, z1],
  [`${tag}n`]: [x1, z1, x0, z1],
  [`${tag}w`]: [x0, z1, x0, z0],
})
const roomAt = (doc: HouseDoc, p: Vec2, levelId = 'ground'): Room => {
  const room = roomsFor(doc, levelId).find((one) => pointInPolygon(p, one.polygon))
  expect(room).toBeDefined()
  return room!
}
const made = (result: Linked | string): Linked => {
  expect(result).not.toBeTypeOf('string')
  return result as Linked
}
/** The house after the press's commit, through the store. */
const committed = (doc: HouseDoc, linked: Linked, label = 'Roof room'): HouseDoc => {
  useHouse.getState().load(doc)
  commitLinked(label, linked)
  return useHouse.getState().doc
}
const ring = (nodes: Vec2[]) => ({ nodes, bulges: nodes.map(() => 0) })
const sits = (roof: RoofShape, nodes: Vec2[]) => sameRing({ nodes: roof.nodes, bulges: roof.bulges }, ring(nodes))
const step = (doc: HouseDoc, change: (draft: HouseDoc) => void) => {
  const draft = structuredClone(doc)
  change(draft)
  settleFollowers(doc, draft)
  return draft
}
const roofOf = (doc: HouseDoc, follower: Follower) => partsOf(doc, follower)[0] as RoofShape
/** The walls drawn one by one as the Wall tool draws them, each split where it meets another. */
const drawn = (walls: Record<string, Ends>): HouseDoc => {
  const doc = docWith({})
  for (const [id, ends] of Object.entries(walls)) expect(Array.isArray(placeWall(doc, wall(id, ends)))).toBe(true)
  return doc
}

describe("Room mode's click on a room (round 2 Q1)", () => {
  const room64 = () => docWith(box(0, 0, 6, 4, ''))

  for (const style of ['flat', 'gable', 'hip', 'mansard', 'shed', 'butterfly'] as RoofStyle[])
    it(`makes the ${style} roof the click made before v49, linked, and the preview is what lands`, () => {
      const doc = room64()
      const room = roomAt(doc, at(1, 1))
      const linked = made(roofForRoom(doc, room, choices(style)))
      const [roof] = linked.roofs
      const [follower] = linked.followers
      expect(roof).toEqual({ ...newRoof(roof.id, roofOutlineOfRoom(room.outline), choices(style)), follower: follower.id })
      expect(follower).toEqual({ ...newFollower(follower.id, 'room-roof', 'ground', 'left', linkTo(doc, room)), ...(style === 'flat' ? {} : { style }) })
      const after = committed(doc, linked)
      expect(after.roofs[roof.id]).toEqual(roof)
      expect(after.followers?.[follower.id]).toEqual(follower)
    })

  it("takes a style from its card as the follower's choice, its overhang still per edge", () => {
    const doc = room64()
    const linked = made(roofForRoom(doc, roomAt(doc, at(1, 1)), choices()))
    const id = linked.roofs[0].id
    committed(doc, linked)
    useHouse.getState().commit('Overhangs', (draft) => void (draft.roofs[id] = { ...draft.roofs[id], overhangs: [0.1, 0.2, 0.3, 0.4] }))
    setFollow(linked.followers[0].id, 'Change roof style', { style: 'gable' })
    const roof = useHouse.getState().doc.roofs[id]
    expect(roof.style).toBe('gable')
    expect(roof.overhangs).toEqual([0.1, 0.2, 0.3, 0.4])
  })

  it('roofs a round room as a cone', () => {
    const doc = docWith({})
    doc.walls.a = { ...wall('a', [0, 0, 4, 0]), bulge: 2 }
    doc.walls.b = { ...wall('b', [4, 0, 0, 0]), bulge: 2 }
    const linked = made(roofForRoom(doc, roomAt(doc, at(2, 0.5)), choices('cone')))
    expect(linked.roofs[0].style).toBe('cone')
    expect(committed(doc, linked).roofs[linked.roofs[0].id]).toEqual(linked.roofs[0])
  })

  it("says why a style does not fit, as the tool did", () => {
    const L = docWith({ a: [0, 0, 6, 0], b: [6, 0, 6, 2], c: [6, 2, 2, 2], d: [2, 2, 2, 6], e: [2, 6, 0, 6], f: [0, 6, 0, 0] })
    expect(roofForRoom(L, roomAt(L, at(1, 1)), choices('gable'))).toBeTypeOf('string')
  })

  describe('a room already roofed is refused (round 3 Q1)', () => {
    const pair = () => docWith({ ...box(0, 0, 4, 4, 'a'), bs: [4, 0, 8, 0], be: [8, 0, 8, 4], bn: [8, 4, 4, 4] })
    const A = at(1, 1)

    it("not by a neighbour's roof meeting it on the wall they share", () => {
      const doc = pair()
      const withB = committed(doc, made(roofForRoom(doc, roomAt(doc, at(6, 1)), choices())))
      expect(roofForRoom(withB, roomAt(withB, A), choices())).not.toBeTypeOf('string')
    })

    it('not by a canopy strip along one of its walls inside', () => {
      const doc = step(pair(), (draft) => void (draft.followers = { C: newFollower('C', 'wall-roof', 'as', 'right') }))
      expect(partsOf(doc, doc.followers!.C)).toHaveLength(1)
      expect(roofForRoom(doc, roomAt(doc, A), choices())).not.toBeTypeOf('string')
    })

    it('not by a roof on another level', () => {
      const doc = pair()
      doc.levels = [
        { id: 'ground', height: 3 },
        { id: 'l1', height: 3 },
      ]
      const nodes = [at(-1, -1), at(9, -1), at(9, 5), at(-1, 5)]
      doc.roofs.up = newRoof('up', ring(nodes), choices('flat', 'l1'))
      expect(roofForRoom(doc, roomAt(doc, A), choices())).not.toBeTypeOf('string')
    })

    it('by a roof drawn by points over the whole house, and by its own linked roof', () => {
      const doc = pair()
      const nodes = [at(-1, -1), at(9, -1), at(9, 5), at(-1, 5)]
      const over = { ...doc, roofs: { all: newRoof('all', ring(nodes), choices()) } }
      expect(roofForRoom(over, roomAt(over, A), choices())).toBe(ALREADY_ROOFED)
      const once = committed(doc, made(roofForRoom(doc, roomAt(doc, A), choices())))
      expect(roofForRoom(once, roomAt(once, A), choices())).toBe(ALREADY_ROOFED)
    })
  })
})

describe('a click on a drawn floor no room holds (R7, round 3 Q2)', () => {
  it('makes a Floor -> Roof follower over it, the preview what lands', () => {
    const doc = docWith(box(0, 0, 4, 4, ''))
    const nodes = [at(6, 0), at(9, 0), at(9, 3), at(6, 3)]
    const floor: FloorShape = { id: 'deck', levelId: 'ground', nodes, finish: DEFAULT_FINISH.floor('deck'), height: 0.3, sideFinish: DEFAULT_FINISH.wall() }
    doc.floors.deck = floor
    const linked = made(roofForFloor(doc, floor, choices('hip')))
    expect(linked.followers[0].pair).toBe('floor-roof')
    expect(linked.followers[0].source).toBe('deck')
    expect(linked.roofs[0].style).toBe('hip')
    const after = committed(doc, linked, 'Roof floor')
    expect(after.roofs[linked.roofs[0].id]).toEqual(linked.roofs[0])
    expect(derive(after, after.followers![linked.followers[0].id]).parts).toHaveLength(1)
    expect(roofForFloor(after, after.floors.deck, choices())).toBe(ALREADY_ROOFED)
  })
})

describe('Follow room on a roof sitting exactly on a room (round 2 Q2)', () => {
  const doc = () => docWith(box(0, 0, 10, 6, ''))
  /** A roof as the click made it before v49, then given each edge its own overhang, its pitches and a dormer. */
  const ordinary = (house: HouseDoc): RoofShape => {
    const room = roomAt(house, at(1, 1))
    const roof: RoofShape = { ...newRoof('R', roofOutlineOfRoom(room.outline), choices('gable')), overhangs: [0.1, 0.2, 0.3, 0.4], pitchDeg: 45, pitchDegB: 50, ridgeAlongFirstEdge: false }
    const dormed = [at(5, 1), at(5, 5), at(2.5, 3), at(7.5, 3)].map((p) => withDormer(roof, newDormer(house, roof, p, 'D'))).find((one) => one !== null)
    expect(dormed).toBeDefined()
    return dormed!
  }

  it('links it, the roof exactly as it was', () => {
    const house = doc()
    const roof = ordinary(house)
    house.roofs.R = roof
    const offer = followRoomFor(house, roof)
    expect(offer).not.toBeNull()
    const after = committed(house, offer!, 'Follow: Room')
    const { follower, ...rest } = after.roofs.R
    expect(follower).toBe(offer!.followers[0].id)
    expect(rest).toEqual(roof)
    expect(after.followers![follower!]).toMatchObject({ pair: 'room-roof', source: 'ground', style: 'gable' })
    // Unlinked, it is offered again, and linking again leaves it the same.
    unlink(follower!)
    const free = useHouse.getState().doc
    expect(free.roofs.R).toEqual(roof)
    expect(followRoomFor(free, free.roofs.R)).not.toBeNull()
  })

  it('is not offered off a room, on Smooth points, on a smooth blend, or on a roof already following', () => {
    const house = doc()
    const roof = ordinary(house)
    const off = { ...roof, nodes: roof.nodes.map((p) => at(p.x + 0.5, p.z)) }
    expect(followRoomFor({ ...house, roofs: { R: off } }, off)).toBeNull()
    const smooth = { ...roof, style: 'flat' as const, smooth: roof.nodes.map(() => true) }
    expect(followRoomFor({ ...house, roofs: { R: smooth } }, smooth)).toBeNull()
    const blended = { ...roof, style: 'flat' as const, smoothBlend: true as const }
    expect(followRoomFor({ ...house, roofs: { R: blended } }, blended)).toBeNull()
    const linked = made(roofForRoom(house, roomAt(house, at(1, 1)), choices()))
    const withLink = committed(house, linked)
    expect(followRoomFor(withLink, withLink.roofs[linked.roofs[0].id])).toBeNull()
  })

  it('is not offered where following would change the roof: a mansard overhanging more than its own', () => {
    const house = doc()
    const room = roomAt(house, at(1, 1))
    const mansard = { ...newRoof('M', roofOutlineOfRoom(room.outline), choices('mansard')), overhangs: [0.1, 0.2, 0.9, 0.4] }
    expect(followRoomFor({ ...house, roofs: { M: mansard } }, mansard)).toBeNull()
    const within = { ...mansard, overhangs: [0.1, 0.1, 0.1, 0.1] }
    expect(followRoomFor({ ...house, roofs: { M: within } }, within)).not.toBeNull()
  })
})

describe('Whole level (round 2 Q4, round 3 Q1)', () => {
  const pair = () => docWith({ s: [0, 0, 4, 0], s2: [4, 0, 8, 0], e2: [8, 0, 8, 4], n2: [8, 4, 4, 4], n: [4, 4, 0, 4], w: [0, 4, 0, 0], p: [4, 0, 4, 4] })
  const BOTH = [at(0, 0), at(8, 0), at(8, 4), at(0, 4)]

  it('one roof over rooms sharing a wall, linked to the walls round them; the wall between them deleted changes nothing', () => {
    const doc = pair()
    const linked = made(wholeLevelRoofs(doc, choices('hip')))
    expect(linked.roofs).toHaveLength(1)
    expect(sits(linked.roofs[0], BOTH)).toBe(true)
    const follower = linked.followers[0] as Extract<Follower, { pair: 'room-roof' }>
    expect(follower.room.map((w) => w.id)).toEqual(['n', 'n2', 's', 's2', 'e2', 'w'].sort())
    const after = committed(doc, linked, 'Roof house')
    const open = step(after, (draft) => {
      const ends = [draft.walls.p.a, draft.walls.p.b]
      delete draft.walls.p
      healJoints(draft, ends)
    })
    expect(derive(open, open.followers![follower.id]).hold).toBeUndefined()
    expect(sits(roofOf(open, open.followers![follower.id]), BOTH)).toBe(true)
  })

  it('a second press roofs only a room added outside since, and leaves the first roof as it was', () => {
    const doc = pair()
    const first = committed(doc, made(wholeLevelRoofs(doc, choices())), 'Roof house')
    const grown = { ...first, walls: { ...first.walls, ...docWith(box(12, 0, 15, 3, 'x')).walls } }
    const again = made(wholeLevelRoofs(grown, choices()))
    expect(again.roofs).toHaveLength(1)
    expect(sits(again.roofs[0], [at(12, 0), at(15, 0), at(15, 3), at(12, 3)])).toBe(true)
    expect(committed(grown, again, 'Roof house').roofs).toMatchObject(first.roofs)
  })

  it('one roof per group of touching rooms, one over a U of rooms, one over a room in a room', () => {
    const apart = docWith({ ...box(0, 0, 4, 4, 'a'), ...box(10, 0, 14, 4, 'b') })
    expect(made(wholeLevelRoofs(apart, choices())).roofs).toHaveLength(2)
    // Three rooms round a court open to the south: no hole, one roof.
    const U = drawn({ ...box(0, 0, 3, 6, 'w'), ...box(6, 0, 9, 6, 'e'), ts: [3, 3, 6, 3], tn: [6, 6, 3, 6] })
    expect(roomsFor(U, 'ground')).toHaveLength(3)
    expect(made(wholeLevelRoofs(U, choices())).roofs).toHaveLength(1)
    const nested = docWith({ ...box(0, 0, 8, 8, 'o'), ...box(3, 3, 5, 5, 'i') })
    const one = made(wholeLevelRoofs(nested, choices()))
    expect(one.roofs).toHaveLength(1)
    expect(sits(one.roofs[0], [at(0, 0), at(8, 0), at(8, 8), at(0, 8)])).toBe(true)
  })

  it('rooms round a court open to the sky (a void in the level above) one by one, the court unroofed', () => {
    const walls: Record<string, Ends> = {}
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) Object.assign(walls, box(i * 4, j * 4, i * 4 + 4, j * 4 + 4, `c${i}${j}`))
    // The grid's shared walls drawn twice: keep one of each pair, as the tools would leave them.
    const doc = docWith(walls)
    const seen = new Set<string>()
    for (const [id, w] of Object.entries(doc.walls)) {
      const key = [w.a, w.b].map((p) => `${p.x},${p.z}`).sort().join('|')
      if (seen.has(key)) delete doc.walls[id]
      else seen.add(key)
    }
    doc.levels = [
      { id: 'ground', height: 3 },
      { id: 'l1', height: 3 },
    ]
    doc.voids.court = { id: 'court', levelId: 'l1', nodes: [at(4, 4), at(8, 4), at(8, 8), at(4, 8)], railing: false, railingFinish: DEFAULT_FINISH.steel() }
    expect(roomsFor(doc, 'ground')).toHaveLength(9)
    const linked = made(wholeLevelRoofs(doc, choices()))
    expect(linked.roofs).toHaveLength(8)
    expect(linked.roofs.some((roof) => pointInPolygon(at(6, 6), roof.nodes))).toBe(false)
  })

  it('leaves out rooms the level above stands over', () => {
    const doc = pair()
    doc.levels = [
      { id: 'ground', height: 3 },
      { id: 'l1', height: 3 },
    ]
    for (const [id, ends] of Object.entries(box(0, 0, 4, 4, 'u')) as [string, Ends][]) doc.walls[id] = { ...wall(id, ends), levelId: 'l1' }
    const linked = made(wholeLevelRoofs(doc, choices()))
    expect(linked.roofs).toHaveLength(1)
    expect(sits(linked.roofs[0], [at(4, 0), at(8, 0), at(8, 4), at(4, 4)])).toBe(true)
  })

  it("takes the tool's style where it fits, else hip, else flat, saying so", () => {
    const L = docWith({ a: [0, 0, 6, 0], b: [6, 0, 6, 2], c: [6, 2, 2, 2], d: [2, 2, 2, 6], e: [2, 6, 0, 6], f: [0, 6, 0, 0] })
    const hip = made(wholeLevelRoofs(L, choices('gable')))
    expect(hip.roofs[0].style).toBe('hip')
    expect(hip.note).toBe('Gable needs 4 straight edges in a rectangle: 1 roof hip')
    const round = docWith({ ...box(10, 0, 14, 4, 'b') })
    round.walls.a = { ...wall('a', [0, 0, 4, 0]), bulge: 2 }
    round.walls.c = { ...wall('c', [4, 0, 0, 0]), bulge: 2 }
    const mixed = made(wholeLevelRoofs(round, choices('gable')))
    expect(mixed.roofs.map((roof) => roof.style).sort()).toEqual(['flat', 'gable'])
    expect(mixed.note).toBe('Gable needs 4 straight edges in a rectangle: 1 roof flat')
    expect(made(wholeLevelRoofs(L, choices('hip'))).note).toBeUndefined()
  })

  it('leaves nothing where there is no room and where all have a roof', () => {
    expect(roofGroups(docWith({ a: [0, 0, 4, 0] }), 'ground')).toEqual([])
    const doc = pair()
    const once = committed(doc, made(wholeLevelRoofs(doc, choices())), 'Roof house')
    expect(roofGroups(once, 'ground')).toEqual([])
  })
})
