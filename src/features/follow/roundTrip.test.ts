// v48 (SPEC v48 rules 7, 22): every pair saved and opened again settles to nothing new, and Unlink leaves its parts as drawn.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import '../../core/pick'
import { docText, parseDoc } from '../../core/save'
import { moveGroup } from '../../core/groupActions'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import type { FloorShape, FollowPair, HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { splitWall } from '../walls/graph'
import { wall } from '../walls/testDocs'
import { unlink } from './followEdit'
import { partsOf } from './links'
import { newFollower, PAIRS, PAIRS_OF } from './pairs'
import { seedPart, settleFollowers } from './settle'

const at = (x: number, z: number): Vec2 => ({ x, z })

/** Two levels; an open wall s on the ground, a 0.6 m platform d beside it, and a gable r over two walls with free rakes. */
function scene(): HouseDoc {
  const doc = emptyDoc()
  doc.levels = [{ id: 'ground', height: 3 }, { id: 'l1', height: 3 }]
  doc.walls.s = wall('s', [0, 0, 6, 0])
  doc.floors.d = { ...(seedPart('floor', 'd', '', 'ground') as FloorShape), nodes: [at(8, 0), at(12, 0), at(12, 4), at(8, 4)], height: 0.6 }
  delete doc.floors.d.follower
  doc.walls.rs = wall('rs', [0, 8, 4, 8])
  doc.walls.rn = wall('rn', [4, 12, 0, 12])
  const roof = { ...(seedPart('roof', 'r', '', 'ground') as RoofShape), nodes: [at(0, 8), at(4, 8), at(4, 12), at(0, 12)], bulges: [0, 0, 0, 0], overhangs: [0.3, 0.3, 0.3, 0.3], style: 'gable', ridgeAlongFirstEdge: true } as RoofShape
  delete roof.follower
  doc.roofs.r = roof
  return doc
}
const SOURCE = { wall: 's', floor: 'd', roof: 'r' } as const
const ALL = Object.values(PAIRS_OF).flat() as FollowPair[]

function made(pair: FollowPair): HouseDoc {
  const doc = scene()
  doc.followers = { F: newFollower('F', pair, SOURCE[PAIRS[pair].source as keyof typeof SOURCE], 'right') }
  settleFollowers(null, doc)
  return doc
}
const unlinked = (part: object) => {
  const rest = { ...part } as { follower?: string }
  delete rest.follower
  return rest
}

/** A part as a follower makes it, less what is the part's own: its id. */
const shapeOf = (parts: readonly object[]) => parts.map((part) => ({ ...part, id: undefined }))

type Change = [string, (draft: HouseDoc) => void]
const shifted = (nodes: Vec2[]) => nodes.map((p) => at(p.x + 1, p.z + 0.5))
const withPoint = (part: { nodes: Vec2[]; bulges?: number[] }) => {
  const [a, b] = part.nodes
  part.nodes.splice(1, 0, at((a.x + b.x) / 2, (a.z + b.z) / 2))
  if (part.bulges) part.bulges.splice(1, 0, 0)
}
const LEVEL: Change = ['level height', (draft) => void (draft.levels[0].height = 3.4)]
const CHANGES: Record<'wall' | 'floor' | 'roof', Change[]> = {
  wall: [
    ['move', (draft) => void Object.assign(draft.walls.s, { a: at(1, 0.5), b: at(7, 0.5) })],
    ['bend', (draft) => void (draft.walls.s.bulge = 0.5)],
    ['add a point', (draft) => void splitWall(draft, draft.walls.s, [at(2, 0)])],
    ['wall height', (draft) => void (draft.walls.s.low = 2.2)],
    LEVEL,
  ],
  floor: [
    ['move', (draft) => void (draft.floors.d.nodes = shifted(draft.floors.d.nodes))],
    ['bend', (draft) => void (draft.floors.d.bulges = [0.5, 0, 0, 0])],
    ['add a point', (draft) => withPoint(draft.floors.d)],
    ['Roundness', (draft) => void Object.assign(draft.floors.d, { smoothBlend: true, roundness: 0.8 })],
    LEVEL,
  ],
  roof: [
    ['move', (draft) => void (draft.roofs.r.nodes = shifted(draft.roofs.r.nodes))],
    ['bend', (draft) => void (draft.roofs.r.bulges = [0, 0.4, 0, 0])],
    ['add a point', (draft) => withPoint(draft.roofs.r)],
    ['Roundness (flat)', (draft) => void Object.assign(draft.roofs.r, { style: 'flat', smoothBlend: true, roundness: 0.8 })],
    LEVEL,
  ],
}

describe('follows each change of its source as a fresh one would draw it (Right when)', () => {
  const cases = ALL.flatMap((pair) => CHANGES[PAIRS[pair].source as keyof typeof SOURCE].map(([name, change]) => [pair, name, change] as const))
  it.each(cases)('%s: %s', (pair, _name, change) => {
    const doc = made(pair)
    const changed = structuredClone(doc)
    change(changed)
    settleFollowers(doc, changed)
    // A fresh follower of the changed source, made from nothing.
    const fresh = structuredClone(changed)
    for (const part of partsOf(fresh, fresh.followers!.F)) {
      delete (fresh.floors as Record<string, unknown>)[part.id]
      delete (fresh.roofs as Record<string, unknown>)[part.id]
      delete (fresh.columns as Record<string, unknown>)[part.id]
      delete (fresh.railings as Record<string, unknown>)[part.id]
    }
    settleFollowers(null, fresh)
    expect(shapeOf(partsOf(changed, changed.followers!.F))).toEqual(shapeOf(partsOf(fresh, fresh.followers!.F)))
    const again = structuredClone(changed)
    settleFollowers(changed, again)
    expect(again).toEqual(changed)
  })
})

describe('a chain of four parts (Right when)', () => {
  it('wall → strip → its roof → that roof\'s posts: one move of the wall, one undo step, and undone in one', () => {
    const doc = scene()
    doc.followers = { A: newFollower('A', 'wall-floor', 's', 'right') }
    settleFollowers(null, doc)
    const strip = partsOf(doc, doc.followers.A)[0].id
    doc.followers.B = newFollower('B', 'floor-roof', strip)
    settleFollowers(null, doc)
    const roof = partsOf(doc, doc.followers.B)[0].id
    doc.followers.C = newFollower('C', 'roof-columns', roof)
    settleFollowers(null, doc)
    const all = (house: HouseDoc) => ['A', 'B', 'C'].flatMap((id) => partsOf(house, house.followers![id]))
    expect(all(doc).length).toBeGreaterThan(2)
    useHouse.getState().load(doc)
    useUI.getState().setTool('select')
    useUI.getState().setSelected([{ kind: 'wall', id: 's' }])
    const steps = useHouse.getState().past.length
    moveGroup({ x: 0, z: 2 })
    const moved = useHouse.getState().doc
    expect(useHouse.getState().past.length).toBe(steps + 1)
    expect(moved.walls.s.a.z).toBe(2)
    // Every part 2 m on, ids kept, and nothing more to settle.
    const shift = (part: object) => JSON.parse(JSON.stringify(part).replace(/"z":(-?[0-9.e-]+)/g, (_, z) => `"z":${Math.round((Number(z) + 2) * 1e6) / 1e6}`))
    expect(all(moved)).toEqual(all(doc).map(shift))
    const again = structuredClone(moved)
    settleFollowers(moved, again)
    expect(again).toEqual(moved)
    useHouse.getState().undo()
    expect(all(useHouse.getState().doc)).toEqual(all(doc))
  })
})

describe('saved, opened again, unlinked (rules 7, 22)', () => {
  it.each(ALL)('%s', (pair) => {
    const doc = made(pair)
    const parts = partsOf(doc, doc.followers!.F)
    expect(parts.length).toBeGreaterThan(0)
    const opened = parseDoc(docText(doc)) as HouseDoc
    expect(opened).not.toBeInstanceOf(Error)
    // The same house (opening writes each record's keys in its own order).
    expect(opened).toEqual(doc)
    const again = structuredClone(opened)
    settleFollowers(opened, again)
    expect(again).toEqual(opened)
    useHouse.getState().load(opened)
    unlink('F')
    const after = useHouse.getState().doc
    expect(after.followers?.F).toBeUndefined()
    const records = { ...after.floors, ...after.roofs, ...after.columns, ...after.railings } as Record<string, object>
    for (const part of parts) expect(records[part.id]).toEqual(unlinked(part))
  })
})
