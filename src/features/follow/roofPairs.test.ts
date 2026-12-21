// v48 phase D (SPEC v48 rules 18, 19, round 3 Q3): the roof pairs, Roof → Columns and Roof → Facade.
import { describe, expect, it } from 'vitest'
import { COLUMN_HEIGHT_MAX } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { moveGroup } from '../../core/groupActions'
import '../../core/pick'
import { useHouse } from '../../core/store'
import type { Column, Follower, FollowPair, HouseDoc, Railing, RoofShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { flatRoofOutline, roofSurfaceAt } from '../roofs/surface'
import { pointInPolygon } from '../../core/geometry'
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
    // Each up to the underside, its top at the lowest of it over the post (the final review's case below).
    for (const c of made) expect(c.height).toBeLessThanOrEqual(roofSurfaceAt(doc, doc.roofs.r, c.at)!.under + 1e-9)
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

  it('settles to the same posts when they stand on the drawn edge: a roof\'s own posts never hold it up', () => {
    // An overhang equal to the set in puts the posts on the drawn line, where a column holds a roof's edge up.
    const doc = following(roofed({}, 0.15), 'roof-columns')
    expect(posts(doc).some((c) => c.at.x === 0)).toBe(true)
    const again = step(doc)
    expect(JSON.stringify(again)).toBe(JSON.stringify(doc))
    expect(JSON.stringify(step(again))).toBe(JSON.stringify(doc))
    // The slab as without them; a column of the user's own on that line still holds the edge (0.15 + its half width).
    const bare = { ...doc, columns: {} }
    expect(flatRoofOutline(doc, doc.roofs.r)).toEqual(flatRoofOutline(bare, bare.roofs.r))
    const own = posts(doc).find((c) => c.at.x === 0 && c.at.z === 2)!
    const theirs = { ...doc, columns: { u: { ...own, id: 'u', follower: undefined } } }
    expect(Math.min(...flatRoofOutline(theirs, theirs.roofs.r).map((p) => p.x))).toBeCloseTo(-0.15 - own.width / 2, 9)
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

describe('under a rounded flat roof (v46 Smooth blend)', () => {
  const rounded = (roundness: number) => roofed({ smoothBlend: true, roundness })
  const inside = (doc: HouseDoc, p: Vec2) => pointInPolygon(p, flatRoofOutline(doc, doc.roofs.r))
  /** The slab as drawn with every column, and as it would be without this follower's posts: one, as they never shape it. */
  const slabs = (doc: HouseDoc) => {
    const bare = { ...doc, columns: Object.fromEntries(Object.entries(doc.columns).filter(([, c]) => c.follower !== 'F')) }
    return [flatRoofOutline(doc, doc.roofs.r), flatRoofOutline(bare, bare.roofs.r)]
  }

  it('rounds its posts alongside the slab, standing inside it, without holding its Roundness back', () => {
    const doc = following(rounded(1), 'roof-columns')
    const made = posts(doc)
    expect(made.length).toBeGreaterThan(4)
    expect(made.every((c) => inside(doc, c.at))).toBe(true)
    // Each post as far inside the rim as on a straight side: on the arc about the rim's centre, 1 - 0.15 from it.
    const centre = at(0.7, 0.7)
    const corner = made.filter((c) => c.at.x < 0.7 && c.at.z < 0.7)
    expect(corner.every((c) => Math.abs(Math.hypot(c.at.x - centre.x, c.at.z - centre.z) - 0.85) < 1e-6)).toBe(true)
    const [drawn, bare] = slabs(doc)
    expect(drawn).toEqual(bare)
    expect(step(doc)).toEqual(doc)
  })

  it('follows the Roundness up and down without stopping where its posts stood', () => {
    let doc = following(rounded(0.5), 'roof-columns')
    for (const roundness of [1.5, 0.8]) {
      doc = step(doc, (draft) => void (draft.roofs.r.roundness = roundness))
      const [drawn, bare] = slabs(doc)
      expect(drawn).toEqual(bare)
      expect(posts(doc).every((c) => inside(doc, c.at))).toBe(true)
    }
  })

  it('hangs its screen inside the rounded slab, its corners curved', () => {
    const doc = following(rounded(1), 'roof-facade')
    const [screen] = screens(doc)
    expect(screen.nodes.length).toBeGreaterThan(8)
    expect(screen.nodes.every((p) => inside(doc, p))).toBe(true)
    expect(step(doc)).toEqual(doc)
  })
})

describe('under a pitched roof with no walls', () => {
  // The gable's posts are measured from the eave as the roof is built (half a wall out when nothing stands there).
  const near = (nodes: readonly Vec2[], p: Vec2) => {
    let best = { d: Infinity, out: at(0, 0) }
    nodes.forEach((a, i) => {
      const b = nodes[(i + 1) % nodes.length]
      const l = Math.hypot(b.x - a.x, b.z - a.z)
      const out = at((b.z - a.z) / l, -(b.x - a.x) / l)
      const d = Math.abs((p.x - a.x) * out.x + (p.z - a.z) * out.z)
      if (d < best.d) best = { d, out }
    })
    // The drawn square winds +x then +z (positive area): its left normal points out of it.
    return best.out
  }
  const styles: RoofShape['style'][] = ['gable', 'hip', 'shed', 'butterfly', 'mansard']
  it.each(styles)('%s: each post under the roof, its edge Set in past it', (style) => {
    const doc = following(roofed({ style, overhangs: style === 'mansard' ? [0.1, 0.1, 0.1, 0.1] : [0.3, 0.3, 0.3, 0.3] }), 'roof-columns')
    const made = posts(doc)
    expect(made.length).toBeGreaterThan(3)
    const setIn = (doc.followers!.F as Extract<Follower, { pair: 'roof-columns' }>).setIn
    for (const c of made) {
      const out = near(doc.roofs.r.nodes, c.at)
      const by = (d: number) => roofSurfaceAt(doc, doc.roofs.r, at(c.at.x + out.x * d, c.at.z + out.z * d))
      expect(by(0)).not.toBeNull()
      expect(by(setIn - 0.02)).not.toBeNull()
      expect(by(setIn + 0.02)).toBeNull()
    }
  })

  it('cone: a ring of posts under a round roof, its edge Set in past each', () => {
    // A 2 m circle as four quarter arcs (each bulging out by its sagitta).
    const sag = 2 * (1 - Math.cos(Math.PI / 4))
    const doc = following(roofed({ style: 'cone', nodes: [at(2, 0), at(4, 2), at(2, 4), at(0, 2)], bulges: [sag, sag, sag, sag] }), 'roof-columns')
    const made = posts(doc)
    expect(made.length).toBeGreaterThan(3)
    for (const c of made) {
      const r = Math.hypot(c.at.x - 2, c.at.z - 2)
      const out = at((c.at.x - 2) / r, (c.at.z - 2) / r)
      const by = (d: number) => roofSurfaceAt(doc, doc.roofs.r, at(c.at.x + out.x * d, c.at.z + out.z * d))
      expect(by(0)).not.toBeNull()
      expect(by(0.13)).not.toBeNull()
      expect(by(0.17)).toBeNull()
    }
  })
})

describe('the final review\'s cases', () => {
  /** A flat roof `id` over the given points, the Roof tool's defaults, `overhang` all round. */
  const flat = (id: string, nodes: Vec2[], overhang: number, patch: Partial<RoofShape> = {}): RoofShape => {
    const roof = { ...(seedPart('roof', id, '', 'ground') as RoofShape), nodes, bulges: nodes.map(() => 0), overhangs: nodes.map(() => overhang), ...patch }
    delete roof.follower
    return roof
  }
  const settled = (doc: HouseDoc): HouseDoc => {
    const draft = structuredClone(doc)
    settleFollowers(null, draft)
    return draft
  }
  const all = (doc: HouseDoc) => Object.values(doc.columns)
  const under = (doc: HouseDoc, p: Vec2) => Object.values(doc.roofs).some((roof) => roofSurfaceAt(doc, roof, p) !== null)

  it('settles two roofs side by side, each with posts by the other\'s edge: no roof reads posts that follow a roof', () => {
    for (const rounded of [false, true]) {
      const doc = roofed()
      delete doc.roofs.r
      const blend = rounded ? { smoothBlend: true as const, roundness: 1 } : {}
      doc.roofs.X = flat('X', square(), 0.4, blend)
      doc.roofs.Z = flat('Z', [at(4.25, 0), at(8, 0), at(8, 4), at(4.25, 4)], 0.3, blend)
      doc.followers = { A: newFollower('A', 'roof-columns', 'X'), B: newFollower('B', 'roof-columns', 'Z') }
      const first = settled(doc)
      const second = step(first)
      expect(second).toEqual(first)
      expect(step(second)).toEqual(first)
    }
  })

  it.each([
    ['gable', 35],
    ['hip', 35],
    ['shed', 35],
    ['butterfly', 35],
    ['mansard', 35],
    ['gable', 70],
  ] as const)('a post under a %s at %i� stops at the lowest underside over its footprint', (style, pitchDeg) => {
    const doc = following(roofed({ style, pitchDeg, pitchDegB: pitchDeg, overhangs: style === 'mansard' ? [0.1, 0.1, 0.1, 0.1] : [0.3, 0.3, 0.3, 0.3] }), 'roof-columns')
    const made = posts(doc)
    expect(made.length).toBeGreaterThan(3)
    for (const c of made) {
      const half = c.width / 2
      const corners = [at(c.at.x - half, c.at.z - half), at(c.at.x + half, c.at.z - half), at(c.at.x + half, c.at.z + half), at(c.at.x - half, c.at.z + half)]
      const lowest = Math.min(...[c.at, ...corners].map((p) => roofSurfaceAt(doc, doc.roofs.r, p)!.under))
      // Held to the tallest a column may be (6 m).
      expect(c.height).toBeCloseTo(Math.min(lowest, COLUMN_HEIGHT_MAX), 6)
    }
  })

  it('stands posts and hangs a screen only under the roof: an acute corner, and a set in deeper than the roof', () => {
    const triangle = roofed()
    triangle.roofs.r = flat('r', [at(0, 0), at(8, 0), at(0, 1)], 1)
    for (const pair of ['roof-columns', 'roof-facade'] as const) {
      const doc = following(triangle, pair)
      const parts = partsOf(doc, doc.followers!.F)
      expect(parts.length).toBeGreaterThan(0)
      const points = pair === 'roof-columns' ? (parts as Column[]).map((c) => c.at) : (parts as Railing[]).flatMap((r) => r.nodes)
      expect(points.every((p) => under(doc, p))).toBe(true)
      expect(step(doc)).toEqual(doc)
    }
    const deep = following(roofed(), 'roof-columns', { setIn: 5, spacing: 0.5 } as Partial<Follower>)
    expect(all(deep).every((c) => under(deep, c.at))).toBe(true)
  })

  it.each([
    ['a sliver triangle', [at(0, 0), at(10, 0), at(5, 1.8)], [0, 0, 0], at(5, -0.25), 0.3],
    ['a thin quad', [at(0, 0), at(10, 0), at(9, 0.5), at(1, 0.5)], [0, 0, 0, 0], at(5, -0.35), 0.4],
  ] as const)('hangs a screen along an edge of %s whose two ends are past the slab (second review)', (_name, nodes, bulges, middle, overhang) => {
    const doc = roofed()
    doc.roofs.r = flat('r', [...nodes], overhang, { bulges: [...bulges] })
    const hung = following(doc, 'roof-facade')
    const screens = partsOf(hung, hung.followers!.F) as Railing[]
    expect(nearestOn(screens, middle)).toBeLessThan(0.01)
    expect(screens.flatMap((r) => r.nodes).every((p) => under(hung, p))).toBe(true)
  })

  it.each([['the wall\'s posts first', ['W', 'P']], ['the roof\'s posts first', ['P', 'W']]] as const)(
    'settles a roof\'s posts after a wall\'s posts that stood on its drawn line, %s in the house (advisor)',
    (_order, order) => {
      // A wall's posts 1.2 out from its face (z = 1.275), a hand-drawn flat roof whose edge runs through them: they
      // hold that edge out by their half width. The wall moves 0.5 away; its posts leave the edge.
      let doc = roofed()
      delete doc.roofs.r
      doc.walls.w = wall('w', [0, 0, 6, 0])
      const made = { W: newFollower('W', 'wall-columns', 'w', 'right'), P: newFollower('P', 'roof-columns', 'r') }
      doc.roofs.r = flat('r', [at(-1, 5.275), at(7, 5.275), at(7, 1.275), at(-1, 1.275)], 0.3)
      doc.followers = Object.fromEntries(order.map((id) => [id, made[id]]))
      doc = settled(doc)
      expect((partsOf(doc, doc.followers!.W) as Column[]).every((c) => Math.abs(c.at.z - 1.275) < 1e-9)).toBe(true)
      const moved = step(doc, (draft) => {
        draft.walls.w = wall('w', [0, -0.5, 6, -0.5])
      })
      // The roof's posts read the wall's posts where they now stand: settling again changes nothing.
      expect(step(moved)).toEqual(moved)
    },
  )

  it('hangs a screen along a rounded roof\'s straight sides between its curved ones (second review)', () => {
    const doc = roofed()
    doc.roofs.r = flat('r', square(), 0.3, { bulges: [0, 0.4, 0, 0.4], smoothBlend: true, roundness: 1 })
    const hung = following(doc, 'roof-facade')
    const screens = partsOf(hung, hung.followers!.F) as Railing[]
    // The middles of the north and south sides, 0.25 out of the drawn line (overhang 0.3, hung 5 cm in).
    expect(nearestOn(screens, at(2, -0.25))).toBeLessThan(0.01)
    expect(nearestOn(screens, at(2, 4.25))).toBeLessThan(0.01)
    expect(screens.flatMap((r) => r.nodes).every((p) => under(hung, p))).toBe(true)
  })
})

/** How far the point is from the nearest of the screens' lines, metres. */
function nearestOn(screens: readonly Railing[], p: Vec2): number {
  let best = Infinity
  for (const { nodes } of screens) {
    for (let i = 1; i < nodes.length; i++) {
      const [a, b] = [nodes[i - 1], nodes[i]]
      const length2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / length2))
      best = Math.min(best, Math.hypot(a.x + (b.x - a.x) * t - p.x, a.z + (b.z - a.z) * t - p.z))
    }
  }
  return best
}

describe('no post inside a wall crossing a free edge (v49 round 1 Q4)', () => {
  it('stands a post each side of a garden wall crossing under the roof\'s edge', () => {
    const doc = roofed()
    doc.walls.x = wall('x', [2, -2, 2, 1])
    const made = posts(following(doc, 'roof-columns'))
    expect(made.every((c) => c.at.z > 1.1 || c.at.z < -2.1 || Math.abs(c.at.x - 2) >= 0.175 - 1e-6)).toBe(true)
    expect(made.filter((c) => c.at.z === -0.15).map((c) => c.at.x)).toEqual(expect.arrayContaining([1.825, 2.175]))
  })
})

describe('v49: an edge under a taller wall is not free (Right when)', () => {
  /** The flat roof over the ground, and a level standing on it whose wall runs along the roof's north edge. */
  function lowerRoof(base?: number): HouseDoc {
    const doc = roofed()
    doc.levels = [
      { id: 'ground', height: 3 },
      { id: 'l1', height: 3, ...(base === undefined ? {} : { base }) },
    ]
    doc.walls.up = { ...wall('up', [4, 4, 0, 4]), levelId: 'l1' }
    return doc
  }

  it('stands no post under an edge a wall of the level above runs along', () => {
    const made = posts(following(lowerRoof(), 'roof-columns'))
    expect(made.length).toBeGreaterThan(0)
    expect(made.every((c) => c.at.z < 4)).toBe(true)
    // The other three edges keep theirs.
    expect(made.some((c) => c.at.z < 0)).toBe(true)
    expect(made.some((c) => c.at.x < 0) && made.some((c) => c.at.x > 4)).toBe(true)
  })

  it('runs no screen along it', () => {
    const made = screens(following(lowerRoof(), 'roof-facade'))
    expect(made.length).toBeGreaterThan(0)
    const along = made.flatMap((r) => r.nodes.slice(1).map((b, i) => [r.nodes[i], b])).filter(([a, b]) => a.z > 4 && b.z > 4)
    expect(along).toEqual([])
  })

  it('leaves an edge free under a level that does not stand on this one (a split level starting lower)', () => {
    const made = posts(following(lowerRoof(2), 'roof-columns'))
    expect(made.some((c) => c.at.z > 4)).toBe(true)
  })
})
