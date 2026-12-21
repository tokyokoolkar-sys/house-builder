// v49 (round 2 Q1, round 3 Q1-Q2; the Right when's room-link test): a roof or floor that follows a room through the
// edits that change a room's walls, each made as the tools make it (walls placed split where they meet, deletes healed).
import { describe, expect, it } from 'vitest'
import { pointInPolygon, signedArea } from '../../core/geometry'
import { extractGroup, insertClip } from '../../core/group'
import { mirrorGroup, moveGroup, rotateGroup } from '../../core/groupActions'
import { addLevel, deleteLevel } from '../../core/levels'
import '../../core/pick'
import { parseDoc, docText } from '../../core/save'
import { useHouse } from '../../core/store'
import type { FloorShape, Follower, FollowPair, HouseDoc, RoofShape, RoomWall, Selection, Vec2, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { leftNormalAt, arcLength, pointAt } from '../walls/arc'
import { healJoints, placeWall } from '../walls/place'
import { gableFrame } from '../roofs/geometry'
import { facesOf } from '../walls/rooms'
import { at, docWith, wall, type Ends } from '../walls/testDocs'
import { roomsFor } from '../walls/useRooms'
import { derive, NO_LEVEL_ABOVE, ROOM_OPEN } from './derive'
import { partsOf } from './links'
import { newFollower } from './pairs'
import { foundRoom, linkTo, sameRing } from './roomLink'
import { settleFollowers } from './settle'

/** A 4 m square room drawn anticlockwise: the room on each wall's right. */
const square = (more: Record<string, Ends> = {}) => docWith({ s: [0, 0, 4, 0], e: [4, 0, 4, 4], n: [4, 4, 0, 4], w: [0, 4, 0, 0], ...more })
const SQUARE = [at(0, 0), at(4, 0), at(4, 4), at(0, 4)]

function step(doc: HouseDoc, change: (draft: HouseDoc) => void = () => {}): HouseDoc {
  const draft = structuredClone(doc)
  change(draft)
  settleFollowers(doc, draft)
  return draft
}

/** The house with follower F of `pair` on the room of the level under `inside`, settled. */
function linked(doc: HouseDoc, inside: Vec2 = at(1, 1), pair: FollowPair = 'room-roof', levelId = 'ground'): HouseDoc {
  const room = roomsFor(doc, levelId)
    .filter((one) => pointInPolygon(inside, one.polygon))
    .sort((p, q) => Math.abs(signedArea(p.polygon)) - Math.abs(signedArea(q.polygon)))[0]
  expect(room).toBeDefined()
  return step(doc, (draft) => void (draft.followers = { F: newFollower('F', pair, levelId, 'left', linkTo(doc, room)) }))
}

const follower = (doc: HouseDoc) => doc.followers?.F as Extract<Follower, { pair: 'room-roof' | 'room-floor' }> | undefined
const part = (doc: HouseDoc) => partsOf(doc, follower(doc)!)[0] as RoofShape & FloorShape
const ring = (nodes: Vec2[]) => ({ nodes, bulges: nodes.map(() => 0) })
const shapeOf = (doc: HouseDoc) => ({ nodes: part(doc).nodes, bulges: part(doc).nodes.map((_, i) => part(doc).bulges?.[i] ?? 0) })
const sitsOn = (doc: HouseDoc, nodes: Vec2[]) => sameRing(shapeOf(doc), ring(nodes))
const draw = (doc: HouseDoc, id: string, ends: Ends) =>
  step(doc, (draft) => {
    const placed = placeWall(draft, wall(id, ends))
    expect(Array.isArray(placed)).toBe(true)
  })
/** The walls gone as a delete takes them: each end they leave healed. */
const removed = (doc: HouseDoc, ...ids: string[]) =>
  step(doc, (draft) => {
    const ends = ids.flatMap((id) => [draft.walls[id].a, draft.walls[id].b])
    for (const id of ids) delete draft.walls[id]
    healJoints(draft, ends)
  })
const waits = (doc: HouseDoc) => derive(doc, follower(doc)!).hold === true
/** A point just past the wall's face on `side`, at its middle. */
const beyond = (w: Wall, side: RoomWall['side']) => {
  const middle = pointAt(w, arcLength(w) / 2)
  const left = leftNormalAt(w, arcLength(w) / 2)
  const by = side === 'left' ? 0.2 : -0.2
  return at(middle.x + left.x * by, middle.z + left.z * by)
}
const grouped = (doc: HouseDoc, ids: string[], act: () => boolean, more: Selection[] = []) => {
  useHouse.getState().load(doc)
  useUI.getState().setTool('select')
  useUI.getState().setSelected([...ids.map((id) => ({ kind: 'wall' as const, id })), ...more])
  expect(act()).toBe(true)
  return useHouse.getState().doc
}

describe('a roof that follows a room (v49 round 2 Q1)', () => {
  it("lies on the room's centre-line outline on its level, and names each wall with the side the room is on", () => {
    const doc = linked(square())
    expect(part(doc).levelId).toBe('ground')
    expect(sitsOn(doc, SQUARE)).toBe(true)
    expect(follower(doc)!.room).toEqual(['e', 'n', 's', 'w'].map((id) => ({ id, side: 'right' })))
  })

  it("reads each wall's side from the boundary's walk, right on a thin L room where its centroid lies past the notch walls", () => {
    // Arms 1 m wide: the centroid (1.86, 1.86) lies beyond both notch walls; two walls drawn the other way round.
    const doc = linked(docWith({ a: [0, 0, 6, 0], b: [6, 0, 6, 1], c: [1, 1, 6, 1], d: [1, 1, 1, 6], e: [1, 6, 0, 6], f: [0, 6, 0, 0] }), at(0.5, 0.5))
    const room = follower(doc)!.room
    expect(room.map((w) => w.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    const L = [at(0, 0), at(6, 0), at(6, 1), at(1, 1), at(1, 6), at(0, 6)]
    for (const { id, side } of room) expect(pointInPolygon(beyond(doc.walls[id], side), L)).toBe(true)
    expect(room.find((w) => w.id === 'c')!.side).toBe('left')
    expect(sitsOn(doc, L)).toBe(true)
  })

  it('stays whole over both halves of a wall drawn inside it, and over a wall standing in it', () => {
    const halves = draw(linked(square()), 'p', [2, 0, 2, 4])
    expect(sitsOn(halves, SQUARE)).toBe(true)
    // The link now names the pieces the partition split s and n into, not the partition.
    const ids = follower(halves)!.room.map((w) => w.id)
    expect(ids).not.toContain('p')
    expect(ids).toHaveLength(6)
    const standing = draw(draw(linked(square()), 'g', [1, 1, 3, 1]), 'stub', [2, 4, 2, 3])
    expect(sitsOn(standing, SQUARE)).toBe(true)
    expect(waits(standing)).toBe(false)
  })

  it("follows a partition from the neighbour's side splitting its wall, then the split healing or losing a piece", () => {
    const split = draw(linked(square()), 'q', [2, -3, 2, 0])
    expect(sitsOn(split, SQUARE)).toBe(true)
    const pieces = follower(split)!.room.filter((w) => split.walls[w.id].a.z === 0 && split.walls[w.id].b.z === 0)
    expect(pieces).toHaveLength(2)
    // The partition deleted: the pieces heal into one wall, the room as it was.
    const healed = removed(split, 'q')
    expect(sitsOn(healed, SQUARE)).toBe(true)
    expect(waits(healed)).toBe(false)
    // A piece deleted instead: the room opens and the roof waits at its shape.
    const east = pieces.find((w) => split.walls[w.id].a.x === 2 || split.walls[w.id].b.x === 2 && split.walls[w.id].a.x === 4)!
    const lost = removed(split, east.id)
    expect(waits(lost)).toBe(true)
    expect(sitsOn(lost, SQUARE)).toBe(true)
  })

  it('covers a room inside a room as itself, and the room round it whole', () => {
    const doc = docWith({ s: [0, 0, 8, 0], e: [8, 0, 8, 8], n: [8, 8, 0, 8], w: [0, 8, 0, 0], is: [3, 3, 5, 3], ie: [5, 3, 5, 5], in: [5, 5, 3, 5], iw: [3, 5, 3, 3] })
    expect(sitsOn(linked(doc, at(4, 4)), [at(3, 3), at(5, 3), at(5, 5), at(3, 5)])).toBe(true)
    expect(sitsOn(linked(doc, at(1, 1)), [at(0, 0), at(8, 0), at(8, 8), at(0, 8)])).toBe(true)
  })

  it('waits at its last shape through a merge and an opened room, saying why, and follows again once the wall is back', () => {
    const pair = docWith({ s: [0, 0, 4, 0], p: [4, 0, 4, 4], n: [4, 4, 0, 4], w: [0, 4, 0, 0], s2: [4, 0, 8, 0], e2: [8, 0, 8, 4], n2: [8, 4, 4, 4] })
    const merged = removed(linked(pair), 'p')
    expect(waits(merged)).toBe(true)
    expect(derive(merged, follower(merged)!).reason).toBe(ROOM_OPEN)
    expect(sitsOn(merged, SQUARE)).toBe(true)
    const kept = part(merged)
    // A commit that changes nothing of it leaves the part exactly as it was.
    expect(part(step(merged, (draft) => void (draft.walls.e2.height = 3.2)))).toEqual(kept)
    // Drawn back the other way round, in a commit of its own: linked again, then following.
    const back = draw(merged, 'p2', [4, 4, 4, 0])
    expect(waits(back)).toBe(false)
    expect(follower(back)!.room.map((w) => w.id)).toContain('p2')
    const opened = removed(linked(square()), 's')
    expect(waits(opened)).toBe(true)
    expect(follower(opened)).toBeDefined()
    const redrawn = draw(opened, 's3', [4, 0, 0, 0])
    expect(waits(redrawn)).toBe(false)
    const moved = step(redrawn, (draft) => {
      draft.walls.e.a = at(5, 0)
      draft.walls.e.b = at(5, 4)
      const s3 = draft.walls.s3
      if (s3.a.x === 4) s3.a = at(5, 0)
      else s3.b = at(5, 0)
      draft.walls.n.a = at(5, 4)
    })
    expect(sitsOn(moved, [at(0, 0), at(5, 0), at(5, 4), at(0, 4)])).toBe(true)
  })

  it('follows a wall redrawn in the same commit as it was deleted', () => {
    const doc = step(linked(square()), (draft) => {
      delete draft.walls.s
      draft.walls.t = wall('t', [4, 0, 0, 0])
    })
    expect(waits(doc)).toBe(false)
    expect(follower(doc)!.room).toContainEqual({ id: 't', side: 'left' })
  })

  it('waits while a wall end is dragged back off its corner, and follows once it is dragged back on', () => {
    const off = step(linked(square()), (draft) => void (draft.walls.n.b = at(0.5, 4)))
    expect(waits(off)).toBe(true)
    expect(sitsOn(off, SQUARE)).toBe(true)
    const on = step(off, (draft) => void (draft.walls.n.b = at(0, 4.5)))
    // n and w no longer meet at a corner yet: still waiting.
    expect(waits(on)).toBe(true)
    const closed = step(on, (draft) => {
      draft.walls.n.b = at(0, 4.5)
      draft.walls.w.a = at(0, 4.5)
    })
    expect(waits(closed)).toBe(false)
    expect(sitsOn(closed, [at(0, 0), at(4, 0), at(4, 4), at(0, 4.5)])).toBe(true)
  })

  it('moves and mirrors with its walls, its first edge on the same wall', () => {
    const doc = linked(square())
    const first = (d: HouseDoc) => [part(d).nodes[0], part(d).nodes[1]]
    const [p, q] = first(doc)
    const moved = grouped(doc, ['s', 'e', 'n', 'w'], () => moveGroup({ x: 2, z: 1 }))
    expect(sitsOn(moved, SQUARE.map((c) => at(c.x + 2, c.z + 1)))).toBe(true)
    expect(first(moved)).toEqual([at(p.x + 2, p.z + 1), at(q.x + 2, q.z + 1)])
    const L = docWith({ a: [0, 0, 6, 0], b: [6, 0, 6, 1], c: [6, 1, 1, 1], d: [1, 1, 1, 6], e: [1, 6, 0, 6], f: [0, 6, 0, 0] })
    const mirrored = grouped(linked(L, at(0.5, 0.5)), ['a', 'b', 'c', 'd', 'e', 'f'], () => mirrorGroup('x'))
    expect(waits(mirrored)).toBe(false)
    // Mirrored across x = 3 (the walls' middle): the L's long arm now runs west from x = 6.
    expect(sitsOn(mirrored, [at(6, 0), at(0, 0), at(0, 1), at(5, 1), at(5, 6), at(6, 6)])).toBe(true)
    // Edge 0 is still the piece of the south wall it was, through a split.
    const split = draw(doc, 'q', [2, -3, 2, 0])
    expect(first(split)).toEqual([p, q])
  })

  it('keeps each edge its number, and its overhang, when the walk round the room starts elsewhere', () => {
    const doc = linked(square())
    const overhangs = part(doc).nodes.map((_, i) => 0.1 * (i + 1))
    const own = step(doc, (draft) => void (draft.roofs[part(doc).id] = { ...part(doc), overhangs }))
    const [p, q] = part(own).nodes
    // w redrawn as a0, whose id sorts first: the face is walked from its corner now.
    const redrawn = step(own, (draft) => {
      delete draft.walls.w
      draft.walls.a0 = wall('a0', [0, 4, 0, 0])
    })
    expect(waits(redrawn)).toBe(false)
    expect(part(redrawn).nodes.slice(0, 2)).toEqual([p, q])
    expect(part(redrawn).overhangs).toEqual(overhangs)
  })

  it('lets go when every wall of its room is deleted: the roof stays, an ordinary roof', () => {
    const doc = linked(square())
    const id = part(doc).id
    const gone = removed(doc, 's', 'e', 'n', 'w')
    expect(gone.followers).toBeUndefined()
    expect(gone.roofs[id].follower).toBeUndefined()
    expect(sameRing({ nodes: gone.roofs[id].nodes, bulges: gone.roofs[id].bulges }, ring(SQUARE))).toBe(true)
  })

  it('settles to the same house twice over', () => {
    const doc = draw(linked(square()), 'p', [2, 0, 2, 4])
    expect(step(doc)).toEqual(doc)
  })

  it('finds a room upstairs closed by a tall wall of the level below', () => {
    const doc = docWith({})
    doc.levels = [
      { id: 'ground', height: 3 },
      { id: 'l1', height: 3 },
    ]
    for (const [id, ends] of Object.entries({ s: [0, 0, 4, 0], e: [4, 0, 4, 4], n: [4, 4, 0, 4] }) as [string, Ends][]) doc.walls[id] = { ...wall(id, ends), levelId: 'l1' }
    doc.walls.w = { ...wall('w', [0, 4, 0, 0]), heightTo: 'l1' } as Wall
    const made = linked(doc, at(1, 1), 'room-roof', 'l1')
    expect(part(made).levelId).toBe('l1')
    expect(sitsOn(made, SQUARE)).toBe(true)
  })
})

describe('a floor over a room below (v49 round 2 Q3)', () => {
  const two = () => {
    const doc = square()
    doc.levels = [
      { id: 'ground', height: 3 },
      { id: 'l1', height: 3 },
    ]
    return doc
  }

  it("lies on the level above on the room's outline, at that level's floor, and follows the room", () => {
    const doc = linked(two(), at(1, 1), 'room-floor')
    expect(part(doc).levelId).toBe('l1')
    expect(part(doc).height).toBe(0)
    expect(sitsOn(doc, SQUARE)).toBe(true)
    const moved = step(doc, (draft) => {
      draft.walls.e.a = at(5, 0)
      draft.walls.e.b = at(5, 4)
      draft.walls.s.b = at(5, 0)
      draft.walls.n.a = at(5, 4)
    })
    expect(sitsOn(moved, [at(0, 0), at(5, 0), at(5, 4), at(0, 4)])).toBe(true)
  })

  it('has nothing to stand on with no level above', () => {
    const doc = square()
    const room = roomsFor(doc, 'ground')[0]
    const made = derive(doc, newFollower('F', 'room-floor', 'ground', 'left', linkTo(doc, room)))
    expect(made.parts).toEqual([])
    expect(made.reason).toBe(NO_LEVEL_ABOVE)
  })
})

describe('the link in a file and in a copy (save v31, round 3 Q2)', () => {
  it('saves and reads back; an older file holds none, a wall entry not well formed is dropped', () => {
    const doc = linked(square())
    const read = parseDoc(docText(doc))
    expect(read).not.toBeInstanceOf(Error)
    expect((read as HouseDoc).followers).toEqual(doc.followers)
    const raw = JSON.parse(docText(doc))
    raw.followers.F.room.push({ id: 7 }, { id: 'x', side: 'up' }, { id: 's', side: 'right' })
    expect(((parseDoc(JSON.stringify(raw)) as HouseDoc).followers!.F as Extract<Follower, { pair: 'room-roof' }>).room).toEqual(follower(doc)!.room)
    const older = { ...raw, version: 30 }
    const readOld = parseDoc(JSON.stringify(older)) as HouseDoc
    expect(readOld.followers).toBeUndefined()
    expect(readOld.roofs[part(doc).id].follower).toBeUndefined()
  })

  it('carries the link to a copy made with all its walls, and none to a copy without them', () => {
    const doc = linked(square())
    const roof = { kind: 'roof' as const, id: part(doc).id }
    const walls = ['s', 'e', 'n', 'w'].map((id) => ({ kind: 'wall' as const, id }))
    const whole = extractGroup(doc, [...walls, roof], { copy: true }).clip
    const result = insertClip(doc, whole, { centre: { x: 2, z: 2 }, offset: { x: 5, z: 0 } }, { freshIds: true })
    expect('error' in result ? result.error : null).toBeNull()
    const pasted = (result as { doc: HouseDoc }).doc
    const settled = step(doc, (draft) => Object.assign(draft, structuredClone(pasted)))
    const copies = Object.values(settled.followers!).filter((f) => f.id !== 'F')
    expect(copies).toHaveLength(1)
    const copy = copies[0] as Extract<Follower, { pair: 'room-roof' }>
    expect(copy.room.every((w) => settled.walls[w.id].a.x >= 5)).toBe(true)
    const copiedRoof = partsOf(settled, copy)[0] as RoofShape
    expect(sameRing({ nodes: copiedRoof.nodes, bulges: copiedRoof.bulges }, ring(SQUARE.map((c) => at(c.x + 5, c.z))))).toBe(true)
    const alone = extractGroup(doc, [roof, walls[0]], { copy: true }).clip
    const lone = insertClip(doc, alone, { centre: { x: 2, z: 2 }, offset: { x: 5, z: 0 } }, { freshIds: true }) as { doc: HouseDoc }
    expect(Object.keys(lone.doc.followers ?? {})).toEqual(['F'])
  })
})

// The reviewer's finding (2026-12-21): the nearest corner gave a moved room's first edge to the next wall. Each edge
// keeps its wall: its overhang, a gable's ridge and the pitch of the slope on it, a shed's high side.
describe('each edge keeps its wall (decision 6)', () => {
  const room = () => docWith({ s: [0, 0, 6, 0], e: [6, 0, 6, 4], n: [6, 4, 0, 4], w: [0, 4, 0, 0] })
  const WALLS = ['s', 'e', 'n', 'w']
  /** The wall under the part's edge i: the one whose middle is the edge's. */
  const edgeWall = (doc: HouseDoc, i: number) => {
    const nodes = part(doc).nodes
    const [p, q] = [nodes[i], nodes[(i + 1) % nodes.length]]
    const middle = at((p.x + q.x) / 2, (p.z + q.z) / 2)
    return Object.values(doc.walls).find((w) => Math.abs((w.a.x + w.b.x) / 2 - middle.x) < 1e-6 && Math.abs((w.a.z + w.b.z) / 2 - middle.z) < 1e-6)?.id
  }
  const byWall = (doc: HouseDoc) => Object.fromEntries(part(doc).nodes.map((_, i) => [edgeWall(doc, i), part(doc).overhangs[i]]))
  /** The pitch of the slope whose eave is on the wall (gableFrame: slope A against `across`). */
  const pitchOn = (doc: HouseDoc, id: string) => {
    const roof = part(doc)
    const frame = gableFrame(roof.nodes, 0, roof.ridgeAlongFirstEdge, 0)
    const side = (i: number) => {
      const [p, q] = [roof.nodes[i % 4], roof.nodes[(i + 1) % 4]]
      return ((p.x + q.x) / 2 - frame.centre.x) * frame.across.x + ((p.z + q.z) / 2 - frame.centre.z) * frame.across.z
    }
    const ridge = roof.ridgeAlongFirstEdge ? 0 : 1
    const a = side(ridge) < side(ridge + 2) ? ridge : ridge + 2
    const edge = [0, 1, 2, 3].find((i) => edgeWall(doc, i) === id)!
    return edge === a ? roof.pitchDeg : edge === (a + 2) % 4 ? roof.pitchDegB : null
  }
  const styled = (style: 'flat' | 'gable' | 'shed') =>
    step(linked(room(), at(1, 1)), (draft) => {
      const id = part(draft).id
      draft.roofs[id] = { ...draft.roofs[id], overhangs: [0.1, 0.2, 0.3, 0.4], pitchDeg: 30, pitchDegB: 45, highEdge: style === 'shed' ? 2 : undefined }
      if (style !== 'flat') (draft.followers!.F as Extract<Follower, { pair: 'room-roof' }>).style = style
    })
  const EDITS: [string, () => boolean][] = [
    ['a move by 3 m', () => moveGroup({ x: 3, z: 0 })],
    ['a move by its own width', () => moveGroup({ x: 6, z: 0 })],
    ['a quarter turn', () => rotateGroup(Math.PI / 2)],
    ['a mirror across x', () => mirrorGroup('x')],
    ['a mirror across z', () => mirrorGroup('z')],
  ]
  for (const withRoof of [false, true])
    for (const [name, act] of EDITS)
      it(`${name} of the walls${withRoof ? ' and the roof' : ' alone'}`, () => {
        for (const style of ['flat', 'gable', 'shed'] as const) {
          const doc = styled(style)
          expect(part(doc).style).toBe(style)
          const after = grouped(doc, WALLS, act, withRoof ? [{ kind: 'roof', id: part(doc).id }] : [])
          expect(waits(after)).toBe(false)
          expect(byWall(after)).toEqual(byWall(doc))
          if (style === 'gable') {
            expect(edgeWall(after, 0)).toBe(edgeWall(doc, 0))
            // The eaves are on the walls under edges 0 and 2 (the ridge along edge 0); slope A's 30, slope B's 45.
            const eaves = [edgeWall(doc, 0)!, edgeWall(doc, 2)!]
            expect(eaves.map((id) => pitchOn(doc, id)).sort()).toEqual([30, 45])
            for (const id of eaves) expect(pitchOn(after, id)).toBe(pitchOn(doc, id))
          }
          if (style === 'shed') expect(edgeWall(after, part(after).highEdge!)).toBe(edgeWall(doc, 2))
          expect(step(after)).toEqual(after)
        }
      })

  it("keeps a curved wall's corners and overhangs through a wall meeting it, and is back as it was once that wall goes", () => {
    const doc = step(linked(square()), (draft) => {
      draft.walls.n = { ...draft.walls.n, bulge: 0.5 }
    })
    const own = step(doc, (draft) => void (draft.roofs[part(doc).id] = { ...part(doc), overhangs: [0.1, 0.2, 0.3, 0.4] }))
    const apex = pointAt(own.walls.n, arcLength(own.walls.n) / 2)
    for (const ends of [[2, 0, apex.x, apex.z], [apex.x, apex.z, 2, 7]] as Ends[]) {
      const met = draw(own, 'p', ends)
      expect(part(met).nodes).toHaveLength(4)
      expect(byWallOf(met)).toEqual(byWallOf(own))
      expect(part(removed(met, 'p'))).toEqual(part(own))
    }
  })
  const byWallOf = (doc: HouseDoc) => part(doc).overhangs

  it('takes no wall touching an arc at one point for the arc', () => {
    const doc = linked(square({}))
    const curved = step(doc, (draft) => void (draft.walls.s = { ...draft.walls.s, bulge: 0.5 }))
    const touched = step(curved, (draft) => {
      draft.walls.s = { ...draft.walls.s, b: at(5, 0) }
      draft.walls.e = { ...draft.walls.e, a: at(5, 0) }
      draft.walls.t = wall('t', [1, -0.5, 3, -0.5])
    })
    expect(follower(touched)!.room.map((w) => w.id)).not.toContain('t')
    expect(waits(touched)).toBe(false)
  })
})

describe('the link as kept (v49 review)', () => {
  it('hands out faces no reader can change', () => {
    const doc = linked(square())
    expect(() => {
      ;(foundRoom(doc, follower(doc)!)!.outline.nodes[1] as Vec2).x = 99
    }).toThrow(TypeError)
    expect(sitsOn(step(doc, (draft) => void (draft.walls.e.height = 3.1)), SQUARE)).toBe(true)
  })

  it('reads a file whose walls are listed in another order without rewriting it', () => {
    const raw = JSON.parse(docText(linked(square())))
    raw.followers.F.room.reverse()
    const read = parseDoc(JSON.stringify(raw)) as HouseDoc
    expect(step(read).followers).toEqual(read.followers)
  })
})

describe('linking again once walls close round the last shape (round 2 Q1)', () => {
  it('a room opened, a partition drawn while it waits, the wall drawn back: whole over both halves', () => {
    const opened = removed(linked(square()), 's')
    const parted = draw(opened, 'p', [2, 4, 2, 0])
    expect(waits(parted)).toBe(true)
    const back = draw(parted, 's3', [0, 0, 4, 0])
    expect(waits(back)).toBe(false)
    expect(sitsOn(back, SQUARE)).toBe(true)
    expect(follower(back)!.room.map((w) => w.id)).not.toContain('p')
  })

  it('a roof over two rooms losing an outside wall, drawn back in a later commit', () => {
    const doc = docWith({ s: [0, 0, 4, 0], s2: [4, 0, 8, 0], e2: [8, 0, 8, 4], n2: [8, 4, 4, 4], n: [4, 4, 0, 4], w: [0, 4, 0, 0], p: [4, 0, 4, 4] })
    const outside = facesOf(['s', 's2', 'e2', 'n2', 'n', 'w'].map((id) => doc.walls[id]))[0].walls
    const two = step(doc, (draft) => void (draft.followers = { F: newFollower('F', 'room-roof', 'ground', 'left', outside) }))
    const BOTH = [at(0, 0), at(8, 0), at(8, 4), at(0, 4)]
    expect(sitsOn(two, BOTH)).toBe(true)
    const opened = removed(two, 'e2')
    expect(waits(opened)).toBe(true)
    const back = draw(opened, 'e3', [8, 4, 8, 0])
    expect(waits(back)).toBe(false)
    expect(sitsOn(back, BOTH)).toBe(true)
    expect(follower(back)!.room.map((w) => w.id)).not.toContain('p')
  })

  it('a floor over a room below, its room opened and closed again', () => {
    const doc = square()
    doc.levels = [
      { id: 'ground', height: 3 },
      { id: 'l1', height: 3 },
    ]
    const opened = removed(linked(doc, at(1, 1), 'room-floor'), 'w')
    expect(waits(opened)).toBe(true)
    const back = draw(opened, 'w2', [0, 0, 0, 4])
    expect(waits(back)).toBe(false)
    expect(sitsOn(back, SQUARE)).toBe(true)
  })
})

describe('a level deleted (round 3 Q2)', () => {
  /** Three levels; a room on the middle one, its roof there and a floor over it on the top one. */
  const three = () => {
    useHouse.getState().load(docWith({}))
    addLevel()
    addLevel()
    const base = useHouse.getState().doc
    const [, mid, top] = base.levels.map((level) => level.id)
    const walls = Object.fromEntries(
      (Object.entries({ s: [0, 0, 4, 0], e: [4, 0, 4, 4], n: [4, 4, 0, 4], w: [0, 4, 0, 0] }) as [string, Ends][]).map(([id, ends]) => [id, { ...wall(id, ends), levelId: mid }]),
    )
    let doc: HouseDoc = { ...base, walls }
    const room = roomsFor(doc, mid)[0]
    doc = step(doc, (draft) => void (draft.followers = { R: newFollower('R', 'room-roof', mid, 'left', linkTo(doc, room)), L: newFollower('L', 'room-floor', mid, 'left', linkTo(doc, room)) }))
    useHouse.getState().load(doc)
    return { mid, top, roof: partsOf(doc, doc.followers!.R)[0].id, floor: partsOf(doc, doc.followers!.L)[0].id }
  }

  it("the room's level: its roof goes with it, the floor over it stays, an ordinary floor", () => {
    const { mid, roof, floor } = three()
    expect(deleteLevel(mid)).toBe(true)
    const doc = useHouse.getState().doc
    expect(doc.roofs[roof]).toBeUndefined()
    expect(doc.floors[floor]).toBeDefined()
    expect(doc.floors[floor].follower).toBeUndefined()
    expect(doc.followers ?? {}).toEqual({})
  })

  it("the floor's own level: the floor goes and its link with it; the roof follows on", () => {
    const { top, roof, floor } = three()
    expect(deleteLevel(top)).toBe(true)
    const doc = useHouse.getState().doc
    expect(doc.floors[floor]).toBeUndefined()
    expect(Object.keys(doc.followers ?? {})).toEqual(['R'])
    expect(doc.roofs[roof].follower).toBe('R')
  })
})
