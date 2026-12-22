// The knife's shapes on floors and roofs that follow something (SPEC v48, v49; v50 rule 7): the follower makes its part
// anew in the commit that moves what it follows, and the shapes on it are settled after it, in the same undo step.
import { beforeEach, describe, expect, it } from 'vitest'
import { signedArea } from '../../core/geometry'
import '../../core/pick'
import { docText, parseDoc } from '../../core/save'
import { useHouse } from '../../core/store'
import type { FollowPair, HouseDoc, ShapeHost, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { mirrorGroup } from '../../core/groupActions'
import { unlink } from '../follow/followEdit'
import { partsOf } from '../follow/links'
import { newFollower } from '../follow/pairs'
import { linkTo } from '../follow/roomLink'
import { docWith } from '../walls/testDocs'
import { roomsFor } from '../walls/useRooms'
import { planOutline } from './flat'
import { faceOf, faceWorld } from './knife/face'
import { circleOutline, knifePrism } from './knife/outline'
import { fitsOn } from './knife/seat'
import { hostSurface } from './knife/surfaces'
import { floor, on, p, PLATE, rooms, turned, lot } from './knife/testFloors'
import { pushed } from './push'

const doc = () => useHouse.getState().doc
const commit = (change: (draft: HouseDoc) => void) => useHouse.getState().commit('Test', change)
const toasts = () => JSON.stringify(useUI.getState().toasts)
const cut = () => doc().shapes.k
const TURN = 0.41

/** The part follower F made. */
const part = (house = doc()): ShapeHost => {
  const follower = house.followers!.F
  return { kind: follower.pair.endsWith('roof') ? 'roof' : 'floor', id: partsOf(house, follower)[0].id }
}

/** A round cut 0.8 m across through the middle of what F made, wherever that is. */
function cutThrough(at: Vec2): void {
  const host = part()
  const face = faceOf(doc(), on(host, 0, host.kind === 'floor' ? doc().floors[host.id].levelId : doc().roofs[host.id].levelId))!
  const [ox, , oz] = faceWorld(face, p(0, 0))
  const [dx, dz] = [at.x - ox, at.z - oz]
  const centre = p(dx * face.along.x + dz * face.along.z, dx * face.up.x + dz * face.up.z)
  commit((draft) => void (draft.shapes.k = knifePrism(draft, face, circleOutline(centre, 0.4), pushed(-5, face.into)!, 'k')))
}

/** The two-storey house, turned, with follower F of its upper or lower room. */
function following(pair: FollowPair, levelId: string): void {
  const house = rooms()
  for (const wall of Object.values(house.walls)) [wall.a, wall.b] = turned([wall.a, wall.b], TURN)
  useHouse.getState().load(house)
  const room = roomsFor(doc(), levelId).sort((q, r) => Math.abs(signedArea(q.polygon)) - Math.abs(signedArea(r.polygon)))[0]
  commit((draft) => void (draft.followers = { F: newFollower('F', pair, levelId, 'left', linkTo(draft, room)) }))
}

/** The east wall of the level moved `by` metres out along the room. */
const moveEast = (prefix: string, by: number) =>
  commit((draft) => {
    const [d] = turned([p(by, 0)], TURN)
    const shift = (q: Vec2) => ({ x: q.x + d.x, z: q.z + d.z })
    const east = [draft.walls[`${prefix}e`].a, draft.walls[`${prefix}e`].b].map((q) => ({ ...q }))
    for (const id of ['n', 'e', 's', 'w']) {
      const wall = draft.walls[prefix + id]
      for (const end of ['a', 'b'] as const) if (east.some((q) => Math.hypot(q.x - wall[end].x, q.z - wall[end].z) < 1e-6)) wall[end] = shift(wall[end])
    }
  })

beforeEach(() => useUI.setState({ viewing: null, selection: null, selected: [], toasts: [], activeLevelId: 'ground' }))

describe.each<[string, FollowPair, string, string]>([
  ['a roof that follows a room', 'room-roof', 'up', 'up-'],
  ['a floor that follows the room under it', 'room-floor', 'ground', ''],
])('a cut in %s', (_name, pair, levelId, prefix) => {
  beforeEach(() => {
    following(pair, levelId)
    cutThrough(turned([p(2, 1)], TURN)[0])
  })

  it('belongs to what the follower made', () => {
    expect(cut().host).toEqual(part())
  })

  it('stays where it is as the room grows, and undo and redo take both together', () => {
    const [before, was] = [structuredClone(cut()), hostSurface(doc(), part())!]
    moveEast(prefix, 1.3)
    expect(Math.abs(signedArea(hostSurface(doc(), part())!.rings[0]))).toBeGreaterThan(Math.abs(signedArea(was.rings[0])) + 3)
    expect(cut()).toEqual(before)
    const after = structuredClone(doc())
    useHouse.getState().undo()
    expect(cut()).toEqual(before)
    useHouse.getState().redo()
    expect(doc()).toEqual(after)
  })

  it('goes with a message when the room shrinks from under it, and one undo brings it back', () => {
    const before = structuredClone(cut())
    moveEast(prefix, -2)
    expect(cut()).toBeUndefined()
    expect(toasts()).toContain('Removed 1 cut that no longer fits')
    useHouse.getState().undo()
    expect(cut()).toEqual(before)
  })

  it('goes along when the whole room is moved', () => {
    const before = planOutline(cut())
    commit((draft) => {
      for (const wall of Object.values(draft.walls)) for (const end of ['a', 'b'] as const) wall[end] = { x: wall[end].x + 1.5, z: wall[end].z - 0.7 }
    })
    planOutline(cut()).forEach((q, i) => {
      expect(q.x).toBeCloseTo(before[i].x + 1.5, 3)
      expect(q.z).toBeCloseTo(before[i].z - 0.7, 3)
    })
  })

  it.each(['x', 'z'] as const)('is mirrored with the room (%s), the walls alone selected', (mirror) => {
    const before = planOutline(cut())
    const walls = Object.values(doc().walls).filter((wall) => wall.levelId === levelId)
    const middle = (axis: 'x' | 'z') => walls.reduce((sum, wall) => sum + wall.a[axis] + wall.b[axis], 0) / (2 * walls.length)
    const [cx, cz] = [middle('x'), middle('z')]
    useUI.setState({ activeLevelId: levelId, selected: walls.map(({ id }) => ({ kind: 'wall', id })) })
    expect(mirrorGroup(mirror)).toBe(true)
    expect(cut().host).toEqual(part())
    const got = planOutline(cut())
    for (const q of before) {
      const want = mirror === 'x' ? p(2 * cx - q.x, q.z) : p(q.x, 2 * cz - q.z)
      expect(Math.min(...got.map((g) => Math.hypot(g.x - want.x, g.z - want.z)))).toBeLessThan(2e-3)
    }
  })

  it('keeps its floor or roof when that stops following, and through a save', () => {
    const before = structuredClone(cut())
    unlink('F')
    expect(doc().followers?.F).toBeUndefined()
    expect(cut()).toEqual(before)
    const read = parseDoc(docText(doc()))
    if (read instanceof Error) throw read
    useHouse.getState().load(read)
    expect(cut()).toEqual(before)
  })
})

it('a cut in a roof that follows a floor goes along as the floor is moved', () => {
  useHouse.getState().load(lot([floor('f', turned(PLATE, TURN))]))
  commit((draft) => void (draft.followers = { F: newFollower('F', 'floor-roof', 'f') }))
  cutThrough(turned([p(2, 1)], TURN)[0])
  const before = planOutline(cut())
  expect(cut().host?.kind).toBe('roof')
  commit((draft) => void (draft.floors.f.nodes = draft.floors.f.nodes.map((q) => ({ x: q.x + 2, z: q.z + 1 }))))
  planOutline(cut()).forEach((q, i) => expect(Math.hypot(q.x - before[i].x - 2, q.z - before[i].z - 1)).toBeLessThan(5e-4))
})

it.each(['x', 'z'] as const)('a cut in the roof of an L-shaped room is mirrored with it (%s)', (mirror) => {
  const corners = [p(-3, -2), p(3, -2), p(3, 0), p(0, 0), p(0, 2), p(-3, 2)]
  const house = docWith(Object.fromEntries(corners.map((a, i) => [`w${i}`, [a.x, a.z, corners[(i + 1) % 6].x, corners[(i + 1) % 6].z] as [number, number, number, number]])))
  useHouse.getState().load(house)
  commit((draft) => void (draft.followers = { F: newFollower('F', 'room-roof', 'ground', 'left', linkTo(draft, roomsFor(doc(), 'ground')[0])) }))
  cutThrough(p(2, -1.2))
  useUI.setState({ selected: Object.keys(house.walls).map((id) => ({ kind: 'wall', id })) })
  expect(mirrorGroup(mirror)).toBe(true)
  expect(cut()?.host).toEqual(part())
  const middle = planOutline(cut()).reduce((sum, q) => p(sum.x + q.x / 64, sum.z + q.z / 64), p(0, 0))
  const want = mirror === 'x' ? p(-2, -1.2) : p(2, 1.2)
  expect(Math.hypot(middle.x - want.x, middle.z - want.z)).toBeLessThan(2e-3)
})

it.each([0.8, 3.2])('a cut at %s m in a strip along a wall stays in the half it stands on when a wall splits the strip', (along) => {
  useHouse.getState().load(docWith({ w: [0, 0, 4, 0] }))
  commit((draft) => void (draft.followers = { F: newFollower('F', 'wall-floor', 'w') }))
  const strip = hostSurface(doc(), part())!.rings[0]
  const side = Math.sign(strip.reduce((sum, q) => sum + q.z, 0))
  cutThrough(p(along, side * 0.6))
  const before = planOutline(cut())
  commit((draft) => void (draft.walls.x = { ...structuredClone(draft.walls.w), id: 'x', a: p(2, 0), b: p(2, side * 3) }))
  expect(partsOf(doc(), doc().followers!.F).length).toBe(2)
  expect(cut()?.host?.kind).toBe('floor')
  expect(planOutline(cut())).toEqual(before)
  expect(fitsOn(hostSurface(doc(), cut().host!)!, cut())).toBe(true)
  expect(toasts()).not.toContain('Removed')
})
