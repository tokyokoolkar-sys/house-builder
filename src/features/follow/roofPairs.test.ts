// v48 phase D (SPEC v48 rules 18, 19, round 3 Q3): the roof pairs, Roof → Columns and Roof → Facade.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { moveGroup } from '../../core/groupActions'
import '../../core/pick'
import { useHouse } from '../../core/store'
import type { Column, Follower, FollowPair, HouseDoc, Railing, RoofShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { roofSurfaceAt } from '../roofs/surface'
import { wall } from '../walls/testDocs'
import { derive, NO_FREE_EDGE } from './derive'
import { partsOf } from './links'
import { newFollower } from './pairs'
import { seedPart, settleFollowers } from './settle'

const at = (x: number, z: number): Vec2 => ({ x, z })
const square = (size = 4) => [at(0, 0), at(size, 0), at(size, size), at(0, size)]

/** A roof on the ground level (3 m walls), the Roof tool's flat defaults with an overhang of `overhang` all round. */
function roofed(patch: Partial<RoofShape> = {}, overhang = 0.3): HouseDoc {
  const doc = emptyDoc()
  doc.levels = [{ id: 'ground', height: 3 }]
  const roof = { ...(seedPart('roof', 'r', '', 'ground') as RoofShape), nodes: square(), bulges: [0, 0, 0, 0], overhangs: [overhang, overhang, overhang, overhang], ...patch }
  delete roof.follower
  doc.roofs.r = roof
  return doc
}

function step(doc: HouseDoc, change: (draft: HouseDoc) => void = () => {}): HouseDoc {
  const draft = structuredClone(doc)
  change(draft)
  settleFollowers(doc, draft)
  return draft
}

const following = (doc: HouseDoc, pair: FollowPair, patch: Partial<Follower> = {}): HouseDoc =>
  step(doc, (draft) => void (draft.followers = { F: { ...newFollower('F', pair, 'r'), ...patch } as Follower }))

const posts = (doc: HouseDoc) => partsOf(doc, doc.followers!.F) as Column[]
const screens = (doc: HouseDoc) => partsOf(doc, doc.followers!.F) as Railing[]
const sortedAt = (columns: readonly Column[]) => columns.map((c) => c.at).sort((p, q) => p.x - q.x || p.z - q.z)

/** A gable over a 4 m square, ridge along x: its eaves (south and north) on walls, its rakes (east and west) free. */
function gable(): HouseDoc {
  const doc = roofed({ style: 'gable', ridgeAlongFirstEdge: true })
  doc.walls.s = wall('s', [0, 0, 4, 0])
  doc.walls.n = wall('n', [4, 4, 0, 4])
  return doc
}

describe('Roof → Columns (round 3 Q3)', () => {
  it('rings a roof free all round under its outer edge, set in, up to the slab', () => {
    const made = posts(following(roofed(), 'roof-columns'))
    // The outer edge -0.3..4.3 (no wall under it), 0.15 in: corners and one post halfway along each 4.3 m side.
    expect(sortedAt(made)).toEqual([at(-0.15, -0.15), at(-0.15, 2), at(-0.15, 4.15), at(2, -0.15), at(2, 4.15), at(4.15, -0.15), at(4.15, 2), at(4.15, 4.15)])
    expect(made.every((c) => c.levelId === 'ground' && c.height === 3 && c.base === undefined)).toBe(true)
  })

  it('stands only under the free rakes of a gable, each post up to the underside above it', () => {
    const doc = following(gable(), 'roof-columns')
    const made = posts(doc)
    expect(made.length).toBeGreaterThan(3)
    // East and west of the walls, none over the eaves' walls.
    expect(made.every((c) => c.at.x < 0 || c.at.x > 4)).toBe(true)
    for (const c of made) expect(c.height).toBeCloseTo(roofSurfaceAt(doc, doc.roofs.r, c.at)!.under, 6)
    // Higher under the ridge than at the eaves.
    const heights = made.map((c) => c.height)
    expect(Math.max(...heights)).toBeGreaterThan(Math.min(...heights) + 0.5)
  })

  it('has no free edge on walls all round, for posts and screens alike', () => {
    const doc = gable()
    doc.walls.e = wall('e', [4, 0, 4, 4])
    doc.walls.w = wall('w', [0, 4, 0, 0])
    for (const pair of ['roof-columns', 'roof-facade'] as const) expect(derive(doc, newFollower('F', pair, 'r'))).toMatchObject({ parts: [], reason: NO_FREE_EDGE })
  })

  it('settles to the same posts when they stand on the drawn edge (their own support is not read)', () => {
    // An overhang equal to the set in puts the posts on the drawn line, where a column holds a roof's edge up.
    const doc = following(roofed({}, 0.15), 'roof-columns')
    expect(posts(doc).some((c) => c.at.x === 0)).toBe(true)
    const again = step(doc)
    expect(JSON.stringify(again)).toBe(JSON.stringify(doc))
    expect(JSON.stringify(step(again))).toBe(JSON.stringify(doc))
  })

  it('gives way to a wall drawn under an edge, and follows the roof moved (real commits)', () => {
    const doc = following(roofed(), 'roof-columns')
    useHouse.getState().load(doc)
    useHouse.getState().commit('Draw wall', (draft) => void (draft.walls.s = wall('s', [0, 0, 4, 0])))
    expect(posts(useHouse.getState().doc).every((c) => c.at.z > 0)).toBe(true)
    useHouse.getState().commit('Delete', (draft) => void delete draft.walls.s)
    expect(sortedAt(posts(useHouse.getState().doc))).toEqual(sortedAt(posts(doc)))
    useUI.getState().setTool('select')
    useUI.getState().setSelected([{ kind: 'roof', id: 'r' }])
    moveGroup({ x: 1, z: 0 })
    expect(sortedAt(posts(useHouse.getState().doc))[0]).toEqual(at(0.85, -0.15))
  })
})

describe('Roof → Facade (v46 round 4 Q4, round 3 Q3)', () => {
  it('hangs Depth down from a flat roof all round, in one loop under its edge', () => {
    const made = screens(following(roofed(), 'roof-facade'))
    expect(made).toHaveLength(1)
    expect(made[0]).toMatchObject({ kind: 'screen', levelId: 'ground', base: 2, height: 1 })
    expect(made[0].nodes[0]).toEqual(made[0].nodes.at(-1))
    expect(made[0].nodes).toContainEqual(at(-0.25, -0.25))
  })

  it('reaches the floor at most: a deep screen is a veranda screen', () => {
    const [deep] = screens(following(roofed(), 'roof-facade', { depth: 5 } as Partial<Follower>))
    expect(deep.height).toBe(3)
    expect(deep.base).toBeUndefined()
  })

  it('hangs under a gable\'s free rakes from their lowest underside', () => {
    const doc = following(gable(), 'roof-facade')
    const made = screens(doc)
    expect(made).toHaveLength(2)
    for (const screen of made) {
      const lowest = Math.min(...screen.nodes.map((p) => roofSurfaceAt(doc, doc.roofs.r, p)!.under))
      expect((screen.base ?? 0) + screen.height).toBeCloseTo(lowest, 6)
      expect(screen.height).toBe(1)
    }
  })
})
