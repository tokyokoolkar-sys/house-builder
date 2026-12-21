// v48 phase C (SPEC v48 rules 17-19): the floor pairs, Floor → Roof, Floor → Columns and Floor → Facade.
import { describe, expect, it } from 'vitest'
import { ROOF_OVERHANG, WALL_THICKNESS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { pointInPolygon } from '../../core/geometry'
import { mirrorGroup, moveGroup, rotateGroup } from '../../core/groupActions'
import { editFloorHeight } from '../floors/floorEdit'
import { newDormer, withDormer } from '../roofs/dormerEdit'
import '../../core/pick'
import { useHouse } from '../../core/store'
import type { Column, FloorShape, Follower, FollowPair, HouseDoc, Railing, RoofShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { wall } from '../walls/testDocs'
import { derive, NO_FREE_EDGE } from './derive'
import { partsOf } from './links'
import { newFollower } from './pairs'
import { settleFollowers } from './settle'

const at = (x: number, z: number): Vec2 => ({ x, z })
const square = (size = 4) => [at(0, 0), at(size, 0), at(size, size), at(0, size)]
const floor = (id: string, levelId: string, nodes: Vec2[], patch: Partial<FloorShape> = {}): FloorShape =>
  ({ id, levelId, nodes, finish: { kind: 'oak', color: '#b98a5e' }, height: 0, sideFinish: { kind: 'plaster', color: 'chalk' }, ...patch }) as FloorShape

/** A house of `levels` levels 3 m tall (stacked, each slab 0.2 m), floor f (4 m square) on the ground. */
function house(levels = 2, nodes = square()): HouseDoc {
  const doc = emptyDoc()
  doc.levels = Array.from({ length: levels }, (_, i) => ({ id: i === 0 ? 'ground' : `l${i}`, height: 3 }))
  doc.floors.f = floor('f', 'ground', nodes)
  return doc
}

function step(doc: HouseDoc, change: (draft: HouseDoc) => void = () => {}): HouseDoc {
  const draft = structuredClone(doc)
  change(draft)
  settleFollowers(doc, draft)
  return draft
}

function following(doc: HouseDoc, pair: FollowPair, source = 'f', patch: Partial<Follower> = {}, id = 'F'): HouseDoc {
  return step(doc, (draft) => {
    draft.followers = { ...draft.followers, [id]: { ...newFollower(id, pair, source), ...patch } as Follower }
  })
}

const partsBy = (doc: HouseDoc, id = 'F') => partsOf(doc, doc.followers![id])
const roofOf = (doc: HouseDoc) => partsBy(doc)[0] as RoofShape
const posts = (doc: HouseDoc, id = 'F') => partsBy(doc, id) as Column[]
const screens = (doc: HouseDoc) => partsBy(doc) as Railing[]
const sortedAt = (columns: readonly Column[]) => columns.map((c) => c.at).sort((p, q) => p.x - q.x || p.z - q.z)

/** Through the store, as the app commits: the house loaded, a selection made, then `act`. */
function live(doc: HouseDoc, selected: { kind: 'floor' | 'wall'; id: string }[], act: () => unknown): HouseDoc {
  useHouse.getState().load(doc)
  useUI.getState().setTool('select')
  useUI.getState().setSelected(selected)
  act()
  return useHouse.getState().doc
}

describe('Floor → Roof (rule 17)', () => {
  it('covers the floor on its level, flat, with the Roof tool overhang on every edge', () => {
    const roof = roofOf(following(house(), 'floor-roof'))
    expect(roof).toMatchObject({ levelId: 'ground', style: 'flat', baseOffset: 0 })
    expect(roof.nodes).toEqual(square())
    expect(roof.overhangs).toEqual([ROOF_OVERHANG, ROOF_OVERHANG, ROOF_OVERHANG, ROOF_OVERHANG])
  })

  it('takes the chosen style while it fits, draws flat meanwhile, and comes back to it', () => {
    const flat = following(house(), 'floor-roof')
    const gable = step(flat, (draft) => void ((draft.followers!.F as Extract<Follower, { pair: 'floor-roof' }>).style = 'gable'))
    expect(roofOf(gable).style).toBe('gable')
    // Restyled as the card restyles: the flat membrane gives way to the pitched default.
    expect(roofOf(flat).slopes.kind).toBe('membrane')
    expect(roofOf(gable).slopes.kind).not.toBe('membrane')
    const curved = step(gable, (draft) => void (draft.floors.f.bulges = [1, 0, 0, 0]))
    expect(roofOf(curved).style).toBe('flat')
    expect(curved.followers!.F).toMatchObject({ style: 'gable' })
    const back = step(curved, (draft) => void delete draft.floors.f.bulges)
    expect(roofOf(back).style).toBe('gable')
  })

  it('keeps its own overhang and high side when the floor moves (real commits)', () => {
    const shed = step(following(house(), 'floor-roof'), (draft) => void ((draft.followers!.F as Extract<Follower, { pair: 'floor-roof' }>).style = 'shed'))
    useHouse.getState().load(shed)
    const id = roofOf(shed).id
    // The card's edits: an overhang (with no edge picked, edge 0's) and the high side.
    useHouse.getState().commit('Change roof overhang', (draft) => {
      draft.roofs[id].overhangs[0] = 0.6
      draft.roofs[id].highEdge = 2
    })
    const edited = roofOf(useHouse.getState().doc)
    expect(edited.overhangs).toEqual([0.6, 0.6, 0.6, 0.6])
    const moved = live(useHouse.getState().doc, [{ kind: 'floor', id: 'f' }], () => moveGroup({ x: 1, z: 0 }))
    const roof = roofOf(moved)
    expect(roof.nodes[0]).toEqual(at(1, 0))
    expect(roof).toMatchObject({ style: 'shed', highEdge: 2, overhangs: [0.6, 0.6, 0.6, 0.6] })
  })
})

describe('Floor → Roof, as a roof\'s own edit (SPEC v17 rule 12)', () => {
  it('drops a dormer its roof no longer has a face for, in the same step', () => {
    let doc = following(house(1, [at(0, 0), at(8, 0), at(8, 6), at(0, 6)]), 'floor-roof', 'f', { style: 'gable' } as Partial<Follower>)
    const roof = roofOf(doc)
    expect(roof.style).toBe('gable')
    const placed = withDormer(roof, newDormer(doc, roof, at(6, 0), 'D'))
    expect(placed).not.toBeNull()
    doc = step(doc, (draft) => void (draft.roofs[roof.id] = placed!))
    expect(roofOf(doc).dormers).toHaveLength(1)
    doc = step(doc, (draft) => {
      draft.floors.f.nodes[1].x = 4
      draft.floors.f.nodes[2].x = 4
    })
    expect(roofOf(doc).dormers).toBeUndefined()
  })

  it('says so in a toast, as a roof edit does, once, on a real commit (v49 round 1 Q4)', () => {
    let doc = following(house(1, [at(0, 0), at(8, 0), at(8, 6), at(0, 6)]), 'floor-roof', 'f', { style: 'gable' } as Partial<Follower>)
    const roof = roofOf(doc)
    doc = step(doc, (draft) => void (draft.roofs[roof.id] = withDormer(roof, newDormer(doc, roof, at(6, 0), 'D'))!))
    useHouse.getState().load(doc)
    useUI.setState({ toasts: [] })
    // A commit that leaves the roof as it is says nothing.
    useHouse.getState().commit('Finish', (draft) => void (draft.floors.f.finish = { kind: 'oak', color: '#a07850' }))
    expect(roofOf(useHouse.getState().doc).dormers).toHaveLength(1)
    expect(useUI.getState().toasts).toEqual([])
    useHouse.getState().commit('Move points', (draft) => {
      draft.floors.f.nodes[1].x = 4
      draft.floors.f.nodes[2].x = 4
    })
    expect(roofOf(useHouse.getState().doc).dormers).toBeUndefined()
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['Removed 1 dormer that no longer fits'])
  })
})

describe('Floor → Columns (rule 18)', () => {
  it('rings a floor free all round, set in, at its corners and evenly between, as tall as the walls', () => {
    const made = posts(following(house(), 'floor-columns'))
    // The inset square 0.15..3.85: four corners and one post halfway along each 3.7 m side (at most 3 m apart).
    expect(made).toHaveLength(8)
    expect(made.every((c) => c.levelId === 'ground' && c.height === 3 && c.base === undefined)).toBe(true)
    expect(sortedAt(made)).toEqual([at(0.15, 0.15), at(0.15, 2), at(0.15, 3.85), at(2, 0.15), at(2, 3.85), at(3.85, 0.15), at(3.85, 2), at(3.85, 3.85)])
    // A floor drawn the other way round stands its posts in the same places.
    const clockwise = posts(following(house(2, [...square()].reverse()), 'floor-columns'))
    expect(sortedAt(clockwise)).toEqual(sortedAt(made))
  })

  it('stands only along free edges, its end posts clear of the wall they meet', () => {
    const doc = house()
    doc.walls.s = wall('s', [0, 0, 4, 0])
    const made = posts(following(doc, 'floor-columns'))
    // Clear of the wall's body by half a post: nothing nearer the wall's line than half a wall and half a post.
    const half = WALL_THICKNESS / 2 + made[0].width / 2
    expect(made.every((c) => c.at.z >= half - 1e-9)).toBe(true)
    expect(made).toHaveLength(7)
  })

  it('stands on a platform up to the wall tops, and under an upper floor on the level below', () => {
    const platform = posts(following(house(1, square()), 'floor-columns', 'f'))
    expect(platform[0].height).toBe(3)
    const raised = step(following(house(1), 'floor-columns'), (draft) => void (draft.floors.f.height = 0.6))
    expect(posts(raised).every((c) => c.base === 0.6 && c.height === 2.4)).toBe(true)
    const upper = house(2)
    upper.floors.f = floor('f', 'l1', square())
    const under = posts(following(upper, 'floor-columns'))
    // From the ground's floor up to the slab under level 1 (its base 3.2 less the 0.2 slab).
    expect(under.every((c) => c.levelId === 'ground' && c.height === 3 && c.base === undefined)).toBe(true)
  })

  it('judges an upper floor\'s edges by the walls under them, where its posts stand; its screen by its own level', () => {
    // A walled box on the ground, the floor above it over the box and a 2 m balcony out east (x 4..6).
    const doc = house(2)
    Object.assign(doc.walls, { s: wall('s', [0, 0, 4, 0]), e: wall('e', [4, 0, 4, 4]), n: wall('n', [4, 4, 0, 4]), w: wall('w', [0, 4, 0, 0]) })
    doc.floors.f = floor('f', 'l1', [at(0, 0), at(6, 0), at(6, 4), at(0, 4)])
    const under = posts(following(doc, 'floor-columns'))
    expect(under.length).toBeGreaterThan(0)
    // Only under the balcony, clear of the box's east wall (none at x <= 4 + half a post + half a wall).
    expect(under.every((c) => c.levelId === 'ground' && c.at.x > 4.15)).toBe(true)
    // Over the box alone, every edge stands on a wall below: no free edge for posts.
    doc.floors.f = floor('f', 'l1', square())
    expect(derive(doc, newFollower('F', 'floor-columns', 'f'))).toMatchObject({ parts: [], reason: NO_FREE_EDGE })
    // The screen stands on the floor itself: the walls of level 1 (none) decide.
    expect(derive(doc, newFollower('F', 'floor-facade', 'f')).parts).toHaveLength(1)
  })

  it('stands no post in a gap too narrow for one clear of the walls at its ends (final review)', () => {
    const doc = house(1)
    Object.assign(doc.walls, { a: wall('a', [0, 0, 1.9, 0]), b: wall('b', [2.1, 0, 4, 0]) })
    const made = posts(following(doc, 'floor-columns'))
    expect(made.length).toBeGreaterThan(0)
    expect(made.filter((c) => c.at.z < 1 && c.at.x > 1 && c.at.x < 3)).toEqual([])
    // A gap just wide enough (a post's width and half a wall each side): one post, in its middle.
    Object.assign(doc.walls, { a: wall('a', [0, 0, 1.825, 0]), b: wall('b', [2.175, 0, 4, 0]) })
    const one = posts(following(doc, 'floor-columns')).filter((c) => c.at.z < 1 && c.at.x > 1 && c.at.x < 3)
    expect(one.map((c) => c.at)).toEqual([at(2, 0.15)])
  })

  it('has no free edge to stand on in a room walled all round', () => {
    const doc = house()
    Object.assign(doc.walls, { s: wall('s', [0, 0, 4, 0]), e: wall('e', [4, 0, 4, 4]), n: wall('n', [4, 4, 0, 4]), w: wall('w', [0, 4, 0, 0]) })
    for (const pair of ['floor-columns', 'floor-facade'] as const) {
      expect(derive(doc, newFollower('F', pair, 'f'))).toMatchObject({ parts: [], reason: NO_FREE_EDGE })
    }
  })

  it('gives way to a wall drawn along an edge and comes back when it goes (real commits)', () => {
    const doc = following(house(), 'floor-columns')
    useHouse.getState().load(doc)
    useHouse.getState().commit('Draw wall', (draft) => void (draft.walls.s = wall('s', [0, 0, 4, 0])))
    expect(posts(useHouse.getState().doc)).toHaveLength(7)
    useHouse.getState().commit('Delete', (draft) => void delete draft.walls.s)
    expect(sortedAt(posts(useHouse.getState().doc))).toEqual(sortedAt(posts(doc)))
  })

  it('stays inside the floor through a mirror of it (real group action)', () => {
    const ell = [at(0, 0), at(4, 0), at(4, 2), at(2, 2), at(2, 4), at(0, 4)]
    const doc = following(house(2, ell), 'floor-columns')
    const mirrored = live(doc, [{ kind: 'floor', id: 'f' }], () => mirrorGroup('x'))
    const outline = mirrored.floors.f.nodes
    expect(outline).not.toEqual(ell)
    expect(posts(mirrored).length).toBeGreaterThan(0)
    expect(posts(mirrored).every((c) => pointInPolygon(c.at, outline))).toBe(true)
  })

  it('follows a floor that follows another, in one step, and settles to nothing more', () => {
    const doc = following(house(), 'floor-floor')
    const upper = partsBy(doc)[0] as FloorShape
    const chain = following(doc, 'floor-columns', upper.id, {}, 'G')
    expect(posts(chain, 'G').every((c) => c.levelId === 'ground' && c.height === 3)).toBe(true)
    const grown = step(chain, (draft) => void (draft.floors.f.nodes = square(6)))
    expect(sortedAt(posts(grown, 'G')).at(-1)).toEqual(at(5.85, 5.85))
    expect(JSON.stringify(step(grown))).toBe(JSON.stringify(grown))
  })
})

describe('Floor → Facade (rule 19)', () => {
  it('screens a floor free all round in one loop, set in, as tall as the storey', () => {
    const [screen] = screens(following(house(), 'floor-facade'))
    expect(screens(following(house(), 'floor-facade'))).toHaveLength(1)
    expect(screen).toMatchObject({ kind: 'screen', levelId: 'ground', height: 3 })
    expect(screen.base).toBeUndefined()
    expect(screen.nodes[0]).toEqual(screen.nodes.at(-1))
    expect(screen.nodes).toContainEqual(at(0.1, 0.1))
    expect(screen.nodes).toContainEqual(at(3.9, 3.9))
  })

  it('stands 2.4 m with no level above, and on a platform', () => {
    expect(screens(following(house(1), 'floor-facade'))[0].height).toBe(2.4)
    const raised = step(following(house(2), 'floor-facade'), (draft) => void (draft.floors.f.height = 0.6))
    expect(screens(raised)[0]).toMatchObject({ base: 0.6, height: 2.4 })
  })

  it('runs only along the free edges, one open screen', () => {
    const doc = house()
    doc.walls.s = wall('s', [0, 0, 4, 0])
    const made = screens(following(doc, 'floor-facade'))
    expect(made).toHaveLength(1)
    expect(made[0].nodes[0]).not.toEqual(made[0].nodes.at(-1))
    // It ends on the wall's line, into the wall's body (as a railing on free edges does), never past it.
    expect(made[0].nodes.every((p) => p.z >= 0)).toBe(true)
    expect(made[0].nodes.filter((p) => p.z === 0)).toHaveLength(2)
  })
})

describe('on a platform, through the real actions (SPEC v13 rule 12, v14 rule 3)', () => {
  /** A 0.6 m platform beside a 3 m level, posts (F) and a screen (S) following it: the platform alone selected. */
  function platform(): HouseDoc {
    let doc = house(1)
    doc.floors.f.height = 0.6
    doc = following(doc, 'floor-columns', 'f', {}, 'F')
    return following(doc, 'floor-facade', 'f', {}, 'S')
  }
  const shape = (doc: HouseDoc) => ({
    posts: sortedAt(posts(doc)).length,
    bases: [...new Set([...posts(doc).map((c) => c.base), ...posts(doc, 'S').map((r) => (r as unknown as Railing).base)])],
    followers: Object.keys(doc.followers ?? {}).sort(),
    columns: Object.keys(doc.columns).length,
    railings: Object.keys(doc.railings).length,
  })

  it('keeps its followers, and their parts on it, through a move, a turn, a mirror and a new height', () => {
    const start = platform()
    const before = shape(start)
    expect(before).toMatchObject({ bases: [0.6], followers: ['F', 'S'], railings: 1 })
    const actions: [string, () => unknown][] = [
      ['move', () => moveGroup({ x: 3, z: 1 })],
      ['turn', () => rotateGroup(Math.PI / 2)],
      ['mirror', () => mirrorGroup('z')],
    ]
    for (const [name, act] of actions) {
      const after = live(start, [{ kind: 'floor', id: 'f' }], act)
      expect([name, shape(after)]).toEqual([name, before])
      expect([name, posts(after).every((c) => pointInPolygon(c.at, after.floors.f.nodes))]).toEqual([name, true])
      expect([name, after]).toEqual([name, step(after)])
    }
    const lifted = live(start, [{ kind: 'floor', id: 'f' }], () => editFloorHeight('f', 1))
    expect(shape(lifted)).toEqual({ ...before, bases: [1] })
    expect(posts(lifted).every((c) => c.height === 2)).toBe(true)
    expect(lifted).toEqual(step(lifted))
  })
})

describe('no post inside a wall crossing a free edge (v49 round 1 Q4)', () => {
  // A wall 15 cm thick at x = 2 crossing the floor's south edge, from 1 m outside to 1 m in; posts 20 cm square.
  const crossed = () => {
    const doc = house(1)
    doc.walls.x = wall('x', [2, -1, 2, 1])
    return doc
  }
  const clearOfX = (c: Column) => c.at.z > 1 + 0.1 || c.at.z < -1 - 0.1 || Math.abs(c.at.x - 2) >= 0.075 + 0.1 - 1e-6

  it('cuts a floor free all round where the wall crosses, a post each side of it', () => {
    const made = posts(following(crossed(), 'floor-columns'))
    expect(made.every(clearOfX)).toBe(true)
    const south = made.filter((c) => c.at.z === 0.15).map((c) => c.at.x)
    expect(south).toEqual(expect.arrayContaining([1.825, 2.175]))
    // The rest of the ring as before: its corners all stand.
    for (const corner of [at(0.15, 0.15), at(3.85, 0.15), at(3.85, 3.85), at(0.15, 3.85)]) expect(made.map((c) => c.at)).toContainEqual(corner)
  })

  it('cuts an open free line too, and leaves a line no wall crosses as it was', () => {
    const doc = crossed()
    doc.walls.n = wall('n', [4, 4, 0, 4])
    const made = posts(following(doc, 'floor-columns'))
    expect(made.every(clearOfX)).toBe(true)
    expect(made.filter((c) => c.at.z === 0.15).map((c) => c.at.x)).toEqual(expect.arrayContaining([1.825, 2.175]))
    const plain = house(1)
    plain.walls.n = wall('n', [4, 4, 0, 4])
    const before = posts(following(plain, 'floor-columns'))
    const after = posts(following(doc, 'floor-columns'))
    const awayFromX = (cs: Column[]) => sortedAt(cs.filter((c) => Math.abs(c.at.x - 2) > 0.5 || c.at.z > 1.2))
    expect(awayFromX(after)).toEqual(awayFromX(before))
  })

  it('cuts a loop where a wall crosses it at its first point, the stretch through that point one row', () => {
    // A diagonal wall through the ring's first post (0.15, 0.15), on the line x + z = 0.3.
    const doc = house(1)
    doc.walls.x = wall('x', [-1, 1.3, 1.3, -1])
    const made = posts(following(doc, 'floor-columns'))
    const fromX = (c: Column) => Math.abs(c.at.x + c.at.z - 0.3) / Math.SQRT2
    expect(made.every((c) => c.at.x > 1.4 || c.at.z > 1.4 || fromX(c) >= 0.175 - 1e-6)).toBe(true)
    expect(made.some((c) => c.at.z === 0.15 && c.at.x > 0.3 && c.at.x < 1)).toBe(true)
    expect(made.some((c) => c.at.x === 0.15 && c.at.z > 0.3 && c.at.z < 1)).toBe(true)
    for (const corner of [at(3.85, 0.15), at(3.85, 3.85), at(0.15, 3.85)]) expect(made.map((c) => c.at)).toContainEqual(corner)
    const keys = made.map((c) => `${c.at.x},${c.at.z}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('keeps no two posts nearer than a post is wide: a stretch too short for two keeps one, a post beside a wall gives way', () => {
    const cases: [Record<string, [number, number, number, number]>, number[] | undefined][] = [
      [{ x: [2, -1, 2, 1], y: [2.4, -1, 2.4, 1] }, undefined],
      [{ x: [3.6, -1, 3.6, 1] }, undefined],
      [{ x: [0.45, -1, 0.45, 1] }, undefined],
      [{ x: [-1, 0.5, 1, 0.5] }, undefined],
      [{ x: [0.3, -3, 0.3, 6] }, [0.3, 0.3, 0.3, 0.3]],
    ]
    for (const [walls, bulges] of cases) {
      const doc = house(1)
      if (bulges) doc.floors.f.bulges = bulges
      for (const [id, ends] of Object.entries(walls)) doc.walls[id] = wall(id, ends)
      const made = posts(following(doc, 'floor-columns'))
      for (let i = 0; i < made.length; i++)
        for (let j = i + 1; j < made.length; j++) expect(Math.hypot(made[i].at.x - made[j].at.x, made[i].at.z - made[j].at.z)).toBeGreaterThanOrEqual(0.2 - 1e-9)
    }
    // Between two walls 40 cm apart, one post, in the middle of the 5 cm its centre may stand on.
    const two = house(1)
    two.walls.x = wall('x', [2, -1, 2, 1])
    two.walls.y = wall('y', [2.4, -1, 2.4, 1])
    expect(posts(following(two, 'floor-columns')).filter((c) => c.at.z === 0.15).map((c) => c.at.x)).toEqual(expect.arrayContaining([1.825, 2.2, 2.575]))
  })
})
