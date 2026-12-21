// v48 phase C (SPEC v48 rules 17-19): the floor pairs, Floor → Roof, Floor → Columns and Floor → Facade.
import { describe, expect, it } from 'vitest'
import { ROOF_OVERHANG, WALL_THICKNESS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { pointInPolygon } from '../../core/geometry'
import { mirrorGroup, moveGroup } from '../../core/groupActions'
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
