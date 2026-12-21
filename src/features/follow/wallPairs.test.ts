// v48 (SPEC v48 rules 12, 13, 16, 18, 19): the wall pairs, a strip, a canopy, a row of columns and a screen out from a
// wall's face, along the wall or its run, and kept on the wall through splits and joins.
import { describe, expect, it } from 'vitest'
import { COLUMN_HEIGHT_MIN, WALL_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import type { Column, FloorShape, Follower, FollowPair, HouseDoc, Railing, RoofShape, Vec2, Wall } from '../../core/types'
import { arcLength, pointAt } from '../walls/arc'
import { healJoints } from '../walls/place'
import { pointInPolygon } from '../../core/geometry'
import { at, docWith, wall, type Ends } from '../walls/testDocs'
import { splitWall } from '../walls/graph'
import '../../core/pick'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { mirrorGroup, rotateGroup } from '../../core/groupActions'
import { extractGroup, insertClip } from '../../core/group'
import { derive, DOES_NOT_FIT } from './derive'
import { prospective } from './followEdit'
import { partsOf } from './links'
import { newFollower } from './pairs'
import { outlineArea } from './path'
import { seedPart, settleFollowers } from './settle'
import { roofTopOnLevel } from '../../core/parapets'
import { newDormer, withDormer } from '../roofs/dormerEdit'
import { wallRun } from './wallRun'

const h = WALL_THICKNESS / 2
const close = (p: Vec2, q: Vec2) => {
  expect(p.x).toBeCloseTo(q.x, 6)
  expect(p.z).toBeCloseTo(q.z, 6)
}

/** A 4 m square room drawn anticlockwise (its walls' left faces outside), and what else is asked for. */
const room = (more: Record<string, Ends> = {}): HouseDoc =>
  docWith({ s: [0, 0, 4, 0], e: [4, 0, 4, 4], n: [4, 4, 0, 4], w: [0, 4, 0, 0], ...more })

function step(doc: HouseDoc, change: (draft: HouseDoc) => void = () => {}): HouseDoc {
  const draft = structuredClone(doc)
  change(draft)
  settleFollowers(doc, draft)
  return draft
}

/** The house with follower F of `pair` on wall `source`, settled. */
function following(doc: HouseDoc, pair: FollowPair, source = 's', patch: Partial<Follower> = {}): HouseDoc {
  return step(doc, (draft) => {
    draft.followers = { F: { ...newFollower('F', pair, source, 'left'), ...patch } as Follower }
  })
}

const follower = (doc: HouseDoc): Follower => doc.followers!.F
const strips = (doc: HouseDoc) => partsOf(doc, follower(doc)) as FloorShape[]
const canopies = (doc: HouseDoc) => partsOf(doc, follower(doc)) as RoofShape[]
const columns = (doc: HouseDoc) => partsOf(doc, follower(doc)) as Column[]
const screens = (doc: HouseDoc) => partsOf(doc, follower(doc)) as Railing[]

describe('the run a wall follower stands along (rule 16)', () => {
  it('is the wall alone at its corners, This wall', () => {
    const doc = room()
    expect(wallRun(doc, doc.walls.s, 'left', false).pieces.map((p) => p.wall.id)).toEqual(['s'])
  })

  it('goes round every corner where two walls meet, Whole run, and closes round the room', () => {
    const doc = room()
    const run = wallRun(doc, doc.walls.s, 'left', true)
    expect(run.pieces.map((p) => p.wall.id)).toEqual(['s', 'e', 'n', 'w'])
    expect(run.closed).toBe(true)
  })

  it('carries on through a partition met on the far face, and stops at one met on its own', () => {
    // s split at x 2 by a partition into the room (its right side).
    const doc = docWith({ s: [0, 0, 2, 0], t: [2, 0, 4, 0], p: [2, 0, 2, 4] })
    expect(wallRun(doc, doc.walls.s, 'left', false).pieces.map((p) => p.wall.id)).toEqual(['s', 't'])
    expect(wallRun(doc, doc.walls.t, 'left', false).pieces.map((p) => p.wall.id)).toEqual(['s', 't'])
    expect(wallRun(doc, doc.walls.s, 'right', false).pieces.map((p) => p.wall.id)).toEqual(['s'])
  })

  it('stops at a wall crossing it, and keeps the walls going its way though drawn the other', () => {
    const crossed = docWith({ s: [0, 0, 2, 0], t: [2, 0, 4, 0], p: [2, -2, 2, 0], q: [2, 0, 2, 2] })
    expect(wallRun(crossed, crossed.walls.s, 'left', false).pieces.map((p) => p.wall.id)).toEqual(['s'])
    const turned = docWith({ s: [0, 0, 2, 0], t: [4, 0, 2, 0] })
    const run = wallRun(turned, turned.walls.s, 'left', false)
    expect(run.pieces.map((p) => [p.wall.id, p.reversed])).toEqual([['s', false], ['t', true]])
  })
})

describe('Wall → Floor (round 1 Q8)', () => {
  it('lays a strip Width out from the outside face, the wall long, at its level floor', () => {
    const doc = following(room(), 'wall-floor')
    const [strip] = strips(doc)
    expect(strip).toMatchObject({ levelId: 'ground', height: 0, follower: 'F' })
    expect(strip.nodes).toEqual([at(0, -h), at(4, -h), at(4, -h - 1.2), at(0, -h - 1.2)])
  })

  it('starts on the outside face, whichever way the room was drawn', () => {
    expect(prospective(room(), 'wall-floor', 'n')).toMatchObject({ side: 'left' })
    const clockwise = docWith({ a: [0, 0, 0, 4], b: [0, 4, 4, 4], c: [4, 4, 4, 0], d: [4, 0, 0, 0] })
    expect(prospective(clockwise, 'wall-floor', 'a')).toMatchObject({ side: 'right' })
  })

  it('lies on the inside face on Side B, its ends at the walls it meets (v49)', () => {
    const doc = following(room(), 'wall-floor', 's', { side: 'right' } as Partial<Follower>)
    expect(strips(doc)[0].nodes).toEqual([at(h, h), at(4 - h, h), at(4 - h, h + 1.2), at(h, h + 1.2)])
  })

  it('goes round the room, Whole run, as two halves meeting flush, mitred at the corners', () => {
    const doc = following(room(), 'wall-floor', 's', { run: true } as Partial<Follower>)
    const halves = strips(doc)
    expect(halves).toHaveLength(2)
    const inner = 4 + 2 * h
    const outer = inner + 2 * 1.2
    const area = halves.reduce((sum, s) => sum + Math.abs(outlineArea({ nodes: s.nodes, bulges: s.nodes.map(() => 0) })), 0)
    expect(area).toBeCloseTo(outer * outer - inner * inner, 6)
    // The outer corner of the strip by e and s.
    expect(halves.some((s) => s.nodes.some((p) => Math.abs(p.x - (4 + h + 1.2)) < 1e-6 && Math.abs(p.z + h + 1.2) < 1e-6))).toBe(true)
  })

  it('follows a curved wall with curved edges, and narrows inside a curve tighter than its width', () => {
    // Bowed 1 m to the left (out of the room): radius 2.5, centre (2, 1.5).
    const doc = docWith({ c: [0, 0, 4, 0] })
    doc.walls.c.bulge = 1
    const outside = following(doc, 'wall-floor', 'c')
    const [strip] = strips(outside)
    const centre = at(2, 1.5)
    const far = Math.hypot(strip.nodes[3].x - centre.x, strip.nodes[3].z - centre.z)
    expect(far).toBeCloseTo(2.5 + h + 1.2, 6)
    expect(strip.bulges?.some((b) => b !== 0)).toBe(true)
    const inside = following(doc, 'wall-floor', 'c', { side: 'right', width: 5 } as Partial<Follower>)
    const [narrow] = strips(inside)
    expect(Math.hypot(narrow.nodes[3].x - centre.x, narrow.nodes[3].z - centre.z)).toBeCloseTo(0.05, 6)
  })

  it('follows the wall moved, in the same step', () => {
    const doc = following(room(), 'wall-floor')
    const moved = step(doc, (draft) => {
      draft.walls.s.a = at(0, -1)
      draft.walls.s.b = at(4, -1)
    })
    expect(strips(moved)[0].nodes[0]).toEqual(at(0, -1 - h))
  })
})

describe('Wall → Roof (round 1 Q10, round 3 Q2)', () => {
  it('is a flat canopy Depth out at the wall top, no overhang', () => {
    const doc = following(room(), 'wall-roof')
    const [canopy] = canopies(doc)
    expect(canopy).toMatchObject({ style: 'flat', baseOffset: 0, overhangs: [0, 0, 0, 0], levelId: 'ground' })
    expect(canopy.nodes).toEqual([at(0, -h), at(4, -h), at(4, -h - 1.2), at(0, -h - 1.2)])
  })

  it('carries a parapet on it with its top, as a roof\'s own edit does (SPEC v20 rule 2)', () => {
    const doc = following(room(), 'wall-roof')
    const [canopy] = canopies(doc)
    const parapet = { ...(seedPart('railing', 'p', '', 'ground') as Railing), nodes: [at(0.5, -0.5), at(3.5, -0.5)], base: roofTopOnLevel(doc, canopy) }
    delete parapet.follower
    const standing = step(doc, (draft) => void (draft.railings.p = parapet))
    const lowered = step(standing, (draft) => void (draft.walls.s.low = WALL_HEIGHT - 0.5))
    expect(canopies(lowered)[0].baseOffset).toBe(-0.5)
    expect(lowered.railings.p.base).toBeCloseTo(parapet.base! - 0.5, 9)
  })

  it('sits on a low wall’s top, held to the roof’s base range', () => {
    const doc = room()
    doc.walls.s.low = WALL_HEIGHT - 0.5
    const made = derive(following(doc, 'wall-roof'), follower(following(doc, 'wall-roof')))
    expect(made.parts[0]).toMatchObject({ baseOffset: -0.5 })
    doc.walls.s.low = 0.4
    const low = following(doc, 'wall-roof')
    expect(canopies(low)[0]).toMatchObject({ baseOffset: -1 })
  })

  it('sheds from the wall on one straight wall, and draws flat keeping Shed on a run or a curve', () => {
    const flat = following(room(), 'wall-roof')
    const shed = step(flat, (draft) => void ((draft.followers!.F as Extract<Follower, { pair: 'wall-roof' }>).style = 'shed'))
    const [lean] = canopies(shed)
    expect(lean).toMatchObject({ style: 'shed', highEdge: 0 })
    // Leaning on the wall: the slope's underside meets the wall top at the high edge, at the canopy's own pitch.
    expect(lean.baseOffset).toBeCloseTo(-(1.2 + h) * Math.tan((lean.pitchDeg * Math.PI) / 180), 5)
    // Restyled as the roof card does: the flat roof's membrane gives way to the pitched default.
    expect(canopies(flat)[0].slopes.kind).toBe('membrane')
    expect(lean.slopes.kind).not.toBe('membrane')
    // On Side B the high edge is the wall's face as well: the canopy's first edge.
    const sideB = step(following(room(), 'wall-roof', 's', { side: 'right', style: 'shed' } as Partial<Follower>))
    expect(canopies(sideB)[0]).toMatchObject({ style: 'shed', highEdge: 0 })
    expect(canopies(sideB)[0].nodes.slice(0, 2).every((p) => Math.abs(p.z - h) < 1e-9)).toBe(true)
    const steeper = step(shed, (draft) => void (Object.values(draft.roofs)[0].pitchDeg = 20))
    expect(canopies(steeper)[0].baseOffset).toBeCloseTo(-(1.2 + h) * Math.tan((20 * Math.PI) / 180), 5)
    const run = following(room(), 'wall-roof', 's', { style: 'shed', run: true } as Partial<Follower>)
    expect(canopies(run).map((r) => r.style)).toEqual(['flat', 'flat'])
    expect(follower(run)).toMatchObject({ style: 'shed' })
    expect(canopies(run)[0]).not.toHaveProperty('highEdge')
  })
})

describe('Wall → Columns (round 1 Q11, rule 18)', () => {
  it('stands a row Set out from the face, one at each end and evenly between, at most Spacing apart', () => {
    const doc = following(room(), 'wall-columns')
    const posts = columns(doc)
    const z = -h - 1.2
    expect(posts.map((c) => c.at)).toEqual([at(0, z), at(2, z), at(4, z)])
    expect(posts.every((c) => c.height === WALL_HEIGHT && c.levelId === 'ground')).toBe(true)
  })

  it('stands one at every corner round a room and none twice', () => {
    const doc = following(room(), 'wall-columns', 's', { run: true } as Partial<Follower>)
    const posts = columns(doc)
    const side = 4 + 2 * (h + 1.2)
    expect(posts).toHaveLength(4 * Math.ceil(side / 3))
    const corner = 4 + h + 1.2
    for (const p of [at(corner, -h - 1.2), at(corner, corner), at(-h - 1.2, corner), at(-h - 1.2, -h - 1.2)])
      expect(posts.some((c) => Math.abs(c.at.x - p.x) < 1e-6 && Math.abs(c.at.z - p.z) < 1e-6)).toBe(true)
  })

  it('stands as tall as the wall, and none beside a wall lower than a column can be', () => {
    const doc = room()
    doc.walls.s.low = 1
    const low = following(doc, 'wall-columns')
    expect(columns(low).every((c) => c.height === 1)).toBe(true)
    doc.walls.s.low = COLUMN_HEIGHT_MIN - 0.1
    const tooLow = following(doc, 'wall-columns')
    expect(columns(tooLow)).toEqual([])
    expect(derive(tooLow, follower(tooLow)).reason).toBe(DOES_NOT_FIT)
  })

  it('shares an edit of one column with the row, and keeps hide and lock per column (rules 11, 20)', () => {
    const doc = following(room(), 'wall-columns')
    const [first, second] = columns(doc).map((c) => c.id)
    const round = step(doc, (draft) => {
      draft.columns[second].section = 'round'
      draft.columns[second].width = 0.3
      draft.columns[first].hidden = true
    })
    expect(columns(round).map((c) => [c.section, c.width])).toEqual([['round', 0.3], ['round', 0.3], ['round', 0.3]])
    expect(columns(round).map((c) => c.hidden ?? false)).toEqual([true, false, false])
    // A locked column keeps its own: the lock stops the user's edits, not the link.
    const locked = step(round, (draft) => void (draft.columns[first].locked = true))
    const painted = step(locked, (draft) => void (draft.columns[second].width = 0.25))
    expect(columns(painted).map((c) => c.width)).toEqual([0.3, 0.25, 0.25])
    // The height is the pair's: a column's own height edit does not hold.
    const tall = step(round, (draft) => void (draft.columns[first].height = 1))
    expect(columns(tall).every((c) => c.height === WALL_HEIGHT)).toBe(true)
  })

  it('picks the whole row when one column is picked, and none of its handles (rules 5, 6)', () => {
    const doc = following(room(), 'wall-columns')
    useHouse.getState().load(doc)
    useUI.getState().setTool('select')
    useUI.getState().setSelection({ kind: 'column', id: columns(doc)[1].id })
    expect(useUI.getState().selected.map((one) => one.id).sort()).toEqual(columns(doc).map((c) => c.id).sort())
    expect(useUI.getState().selection).toBeNull()
    // An ordinary wall is still one pick.
    useUI.getState().setSelection({ kind: 'wall', id: 'e' })
    expect(useUI.getState().selection).toEqual({ kind: 'wall', id: 'e' })
  })

  it('spaces along a curve by length', () => {
    const doc = docWith({ c: [0, 0, 4, 0] })
    doc.walls.c.bulge = 2
    const made = following(doc, 'wall-columns', 'c', { setOut: 0, spacing: 1 } as Partial<Follower>)
    const posts = columns(made)
    // A half circle of radius 2 + h: its length over 1 m gaps, rounded up, one more post than gaps.
    expect(posts).toHaveLength(Math.ceil(Math.PI * (2 + h)) + 1)
  })
})

describe('Wall → Facade (v46 round 4 Q2)', () => {
  it('stands a screen Set out from the face, the wall long and as tall, with the Slats preset', () => {
    const doc = following(room(), 'wall-facade')
    const [screen] = screens(doc)
    expect(screen).toMatchObject({ kind: 'screen', height: WALL_HEIGHT, levelId: 'ground' })
    expect(screen.nodes).toHaveLength(2)
    close(screen.nodes[0], at(0, -h - 0.6))
    close(screen.nodes[1], at(4, -h - 0.6))
    expect(screen).toHaveProperty('facade')
  })
})

describe('as much as fits (rule 13, round 3 Q5)', () => {
  it('draws no row or screen past a curve\'s centre, where a strip narrows to it', () => {
    // A half circle of radius 2 bowing to its left (-z): its right face is inside, 3 m out passes the centre.
    const curve = docWith({ c: [0, 0, 4, 0] })
    curve.walls.c.bulge = 2
    const inside = (pair: FollowPair) => derive(curve, { ...newFollower('F', pair, 'c', 'right'), setOut: 3, width: 3 } as unknown as Follower)
    expect(inside('wall-columns')).toMatchObject({ parts: [], reason: DOES_NOT_FIT })
    expect(inside('wall-facade')).toMatchObject({ parts: [], reason: DOES_NOT_FIT })
    expect(inside('wall-floor').parts).toHaveLength(1)
    // Outside the curve the row stands on the wider circle.
    const outside = derive(curve, { ...newFollower('F', 'wall-columns', 'c', 'left'), setOut: 3 } as unknown as Follower)
    expect(outside.parts.length).toBeGreaterThan(2)
  })

  // A run with a 2 m recess in its outside face (walls a to e, left = outside = -z): the strips out from the recess's two
  // sides overlap, so the exact band folds and the trimmed one is drawn.
  const recess = () => docWith({ a: [0, 0, 2, 0], b: [2, 0, 2, 0.6], c: [2, 0.6, 4, 0.6], d: [4, 0.6, 4, 0], e: [4, 0, 6, 0] })
  const facesOf = () => [
    [at(0, -h), at(2 + h, -h)],
    [at(2 + h, -h), at(2 + h, 0.6 - h)],
    [at(2 + h, 0.6 - h), at(4 - h, 0.6 - h)],
    [at(4 - h, 0.6 - h), at(4 - h, -h)],
    [at(4 - h, -h), at(6, -h)],
  ]
  const toFace = (p: Vec2) =>
    Math.min(
      ...facesOf().map(([a, b]) => {
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2)))
        return Math.hypot(p.x - (a.x + (b.x - a.x) * t), p.z - (a.z + (b.z - a.z) * t))
      }),
    )

  it('trims a strip where it overlaps itself instead of drawing nothing', () => {
    const doc = following(recess(), 'wall-floor', 'a', { run: true } as Partial<Follower>)
    const [strip, ...more] = strips(doc)
    expect(more).toEqual([])
    expect(strip.nodes.length).toBeGreaterThanOrEqual(4)
    // It fills the recess and reaches no further than Width from the face.
    expect(pointInPolygon(at(3, 0.3), strip.nodes)).toBe(true)
    expect(pointInPolygon(at(1, -1), strip.nodes)).toBe(true)
    expect(Math.max(...strip.nodes.map(toFace))).toBeLessThanOrEqual(1.2 + 1e-6)
  })

  it('stands the columns and the screen along the trimmed band’s far side', () => {
    const posts = following(recess(), 'wall-columns', 'a', { run: true } as Partial<Follower>)
    // Set out from the face as the exact push stands them: no nearer than Set out, no further than a mitred corner.
    const set = (p: Vec2) => {
      expect(toFace(p)).toBeGreaterThanOrEqual(1.2 - 1e-6)
      expect(toFace(p)).toBeLessThanOrEqual(1.2 * Math.SQRT2 + 1e-6)
    }
    expect(columns(posts).length).toBeGreaterThan(2)
    for (const c of columns(posts)) set(c.at)
    const screen = following(recess(), 'wall-facade', 'a', { run: true, setOut: 1.2 } as Partial<Follower>)
    const [one] = screens(screen)
    expect(one.nodes.length).toBeGreaterThanOrEqual(2)
    for (const p of one.nodes) set(p)
  })

  it('keeps exact curves where nothing folds', () => {
    const doc = docWith({ c: [0, 0, 4, 0] })
    doc.walls.c.bulge = 1
    expect(strips(following(doc, 'wall-floor', 'c'))[0].bulges?.some((b) => b !== 0)).toBe(true)
  })
})

describe('kept on its wall (rule 16)', () => {
  it('keeps its whole face when a partition splits the wall from the far side', () => {
    const doc = following(room(), 'wall-floor')
    const split = step(doc, (draft) => {
      splitWall(draft, draft.walls.s, [at(2, 0)])
      draft.walls.p = wall('p', [2, 0, 2, 4])
    })
    expect(strips(split)[0].nodes).toEqual([at(0, -h), at(4, -h), at(4, -h - 1.2), at(0, -h - 1.2)])
  })

  it('follows the joined wall when its own is joined into the one before it', () => {
    const doc = following(docWith({ s: [0, 0, 2, 0], t: [2, 0, 4, 0] }), 'wall-floor', 't')
    const healed = step(doc, (draft) => healJoints(draft, [at(2, 0)]))
    expect(Object.keys(healed.walls)).toEqual(['s'])
    expect(follower(healed)).toMatchObject({ source: 's', side: 'left' })
    expect(strips(healed)[0].nodes).toEqual([at(0, -h), at(4, -h), at(4, -h - 1.2), at(0, -h - 1.2)])
  })

  it('keeps its face when the join turns its wall end for end', () => {
    // s drawn right to left, t left to right: the join keeps s, turned to run as t does.
    const doc = following(docWith({ s: [2, 0, 0, 0], t: [2, 0, 4, 0] }), 'wall-floor', 's', { side: 'right' } as Partial<Follower>)
    const before = strips(doc)[0].nodes
    expect(before.every((p) => p.z < 0)).toBe(true)
    const healed = step(doc, (draft) => healJoints(draft, [at(2, 0)]))
    const kept: Wall = healed.walls[follower(healed).source]
    expect(kept).toBeDefined()
    expect(strips(healed)[0].nodes.every((p) => p.z < 0)).toBe(true)
  })

  /** The strip of follower `id` lies wholly to the left of its source wall (the face the follower is on). */
  const onLeft = (doc: HouseDoc, id: string) => {
    const f = doc.followers![id] as Extract<Follower, { pair: 'wall-floor' }>
    const w = doc.walls[f.source]
    const left = { x: w.b.z - w.a.z, z: -(w.b.x - w.a.x) }
    const parts = partsOf(doc, f) as FloorShape[]
    return f.side === 'left' && parts.length > 0 && parts.every((p) => p.nodes.every((q) => (q.x - w.a.x) * left.x + (q.z - w.a.z) * left.z > 0))
  }
  const grouped = (doc: HouseDoc, ids: string[], act: () => boolean) => {
    useHouse.getState().load(doc)
    useUI.getState().setTool('select')
    useUI.getState().setSelected(ids.map((id) => ({ kind: 'wall' as const, id })))
    expect(act()).toBe(true)
    return useHouse.getState().doc
  }

  it('stays on its face through a mirror or a half turn of its wall (SPEC v8 Q14, rule 9)', () => {
    const doc = following(room(), 'wall-floor')
    // Across the line along z the wall lands as it was: the strip stays south.
    const acrossZ = grouped(doc, ['s'], () => mirrorGroup('x'))
    expect(onLeft(acrossZ, 'F')).toBe(true)
    expect(strips(acrossZ)[0].nodes.every((p) => p.z < 0)).toBe(true)
    // Across its own line the wall turns over, its outside face going north, and the strip with it.
    const acrossX = grouped(doc, ['s'], () => mirrorGroup('z'))
    expect(onLeft(acrossX, 'F')).toBe(true)
    expect(strips(acrossX)[0].nodes.every((p) => p.z > 0)).toBe(true)
    // Half a turn about its middle in one step goes as two quarter turns do: the strip goes round with it.
    const turned = grouped(doc, ['s'], () => rotateGroup(Math.PI))
    expect(onLeft(turned, 'F')).toBe(true)
    expect(strips(turned)[0].nodes.every((p) => p.z > 0)).toBe(true)
  })

  it('stays on the copy\'s face in a mirrored paste of its wall (rule 9)', () => {
    const doc = following(room(), 'wall-floor')
    const { clip } = extractGroup(doc, [{ kind: 'wall', id: 's' }, ...strips(doc).map((p) => ({ kind: 'floor' as const, id: p.id }))], { copy: true })
    for (const mirror of ['x', 'z'] as const) {
      const result = insertClip(doc, clip, { centre: { x: 2, z: 0 }, offset: { x: 0, z: -6 }, mirror }, { freshIds: true })
      if ('error' in result) throw new Error(result.error)
      const next = structuredClone(result.doc)
      settleFollowers(doc, next)
      const copy = Object.values(next.followers!).find((f) => f.id !== 'F')!
      expect(onLeft(next, copy.id)).toBe(true)
    }
  })

  it('keeps every strip outside when the whole room is mirrored', () => {
    const doc = step(following(room(), 'wall-floor'), (draft) => {
      draft.followers!.G = newFollower('G', 'wall-floor', 'e', 'left')
    })
    for (const axis of ['x', 'z'] as const) {
      const mirrored = grouped(doc, ['s', 'e', 'n', 'w'], () => mirrorGroup(axis))
      expect(onLeft(mirrored, 'F')).toBe(true)
      expect(onLeft(mirrored, 'G')).toBe(true)
      // Outside: off the room's square.
      for (const part of [...strips(mirrored), ...(partsOf(mirrored, mirrored.followers!.G) as FloorShape[])]) {
        expect(part.nodes.some((p) => p.x < 0 || p.x > 4 || p.z < 0 || p.z > 4)).toBe(true)
        expect(part.nodes.every((p) => !(p.x > 0.1 && p.x < 3.9 && p.z > 0.1 && p.z < 3.9))).toBe(true)
      }
    }
  })

  it('drops the follower with its wall deleted and keeps its parts', () => {
    const doc = following(room(), 'wall-floor')
    const gone = step(doc, (draft) => void delete draft.walls.s)
    expect(gone.followers).toBeUndefined()
    expect(Object.values(gone.floors)).toHaveLength(1)
    expect(Object.values(gone.floors)[0].follower).toBeUndefined()
  })

  it('leaves a moved wall’s follower on the same wall', () => {
    const doc = following(room(), 'wall-floor')
    const moved = step(doc, (draft) => {
      draft.walls.s.a = at(0, -2)
      draft.walls.s.b = at(4, -2)
    })
    expect(follower(moved)).toMatchObject({ source: 's', side: 'left' })
    const middle = pointAt(moved.walls.s, arcLength(moved.walls.s) / 2)
    expect(middle).toEqual(at(2, -2))
  })

  it('changes nothing on an edit that moves nothing of it', () => {
    const doc = following(room(), 'wall-floor')
    const same = step(doc, (draft) => void (draft.walls.n.finish.left = { kind: 'plaster', color: 'sand' }))
    expect(JSON.stringify(same.floors)).toBe(JSON.stringify(doc.floors))
    close(strips(same)[0].nodes[0], at(0, -h))
  })
})

describe('clear of the other walls (v49 round 1 Q4)', () => {
  const inner = 4 - h
  it('stops a strip deeper than the room at the opposite wall', () => {
    const [strip, ...more] = strips(following(room(), 'wall-floor', 's', { side: 'right', width: 6 } as Partial<Follower>))
    expect(more).toHaveLength(0)
    expect(strip.nodes).toEqual([at(h, h), at(inner, h), at(inner, inner), at(h, inner)])
  })

  it('stops a canopy at the opposite wall, and a shed one keeps its high edge on its wall', () => {
    for (const style of ['flat', 'shed'] as const) {
      const [canopy, ...more] = canopies(following(room(), 'wall-roof', 's', { side: 'right', depth: 6, style } as Partial<Follower>))
      expect(more).toHaveLength(0)
      expect(canopy.nodes).toEqual([at(h, h), at(inner, h), at(inner, inner), at(h, inner)])
      expect(canopy.style).toBe(style)
    }
  })

  it('lets a canopy run over a wall lower than its wall', () => {
    const doc = room()
    doc.walls.n.low = 1
    const [canopy] = canopies(following(doc, 'wall-roof', 's', { side: 'right', depth: 6 } as Partial<Follower>))
    expect(Math.max(...canopy.nodes.map((p) => p.z))).toBeCloseTo(h + 6, 6)
  })

  it('stops at a partition across the room, runs under a wall standing inside it (a floor has no hole), and is as before where it meets no wall', () => {
    const split = docWith({ s: [0, 0, 4, 0], e1: [4, 0, 4, 2], e2: [4, 2, 4, 4], n: [4, 4, 0, 4], w1: [0, 4, 0, 2], w2: [0, 2, 0, 0], p: [0, 2, 4, 2] })
    const [strip, ...more] = strips(following(split, 'wall-floor', 's', { side: 'right', width: 3 } as Partial<Follower>))
    expect(more).toHaveLength(0)
    expect(strip.nodes).toEqual([at(h, h), at(inner, h), at(inner, 2 - h), at(h, 2 - h)])
    const standing = strips(following(room({ p: [1, 2, 3, 2] }), 'wall-floor', 's', { side: 'right', width: 3 } as Partial<Follower>))
    expect(standing).toHaveLength(1)
    expect(standing[0].nodes).toEqual([at(h, h), at(inner, h), at(inner, h + 3), at(h, h + 3)])
    expect(strips(following(room(), 'wall-floor'))[0].nodes).toEqual([at(0, -h), at(4, -h), at(4, -h - 1.2), at(0, -h - 1.2)])
  })

  it('draws a loop whose halves both fill the room as one piece', () => {
    const parts = strips(following(room(), 'wall-floor', 's', { side: 'right', width: 5, run: true } as Partial<Follower>))
    expect(parts).toHaveLength(1)
    expect(Math.abs(outlineArea({ nodes: parts[0].nodes, bulges: parts[0].nodes.map(() => 0) }))).toBeCloseTo((inner - h) ** 2, 6)
  })

  it('stops at an opposite wall exactly as long as the strip, with no walls at its sides, on a house turned off the axes', () => {
    const turn = (Math.PI / 180) * 30
    const on = (x: number, z: number) => at(x * Math.cos(turn) - z * Math.sin(turn), x * Math.sin(turn) + z * Math.cos(turn))
    const back = (p: Vec2) => at(p.x * Math.cos(turn) + p.z * Math.sin(turn), -p.x * Math.sin(turn) + p.z * Math.cos(turn))
    const ends = (ax: number, az: number, bx: number, bz: number): Ends => [on(ax, az).x, on(ax, az).z, on(bx, bz).x, on(bx, bz).z]
    const doc = docWith({ a: ends(0, 0, 4, 0), b: ends(0, 2, 4, 2) })
    const [strip, ...more] = strips(following(doc, 'wall-floor', 'a', { side: 'right', width: 3 } as Partial<Follower>))
    expect(more).toHaveLength(0)
    const got = strip.nodes.map(back)
    const want = [at(0, h), at(4, h), at(4, 2 - h), at(0, 2 - h)]
    expect(got).toHaveLength(4)
    want.forEach((p, i) => close(got[i], p))
  })

  it('leaves a corner of the room it reaches standing whole: the square its two walls make there is cut too', () => {
    // A garden wall 1.5 m south of the room, its strip 2 m deep reaching past the room's south wall.
    const doc = room({ g: [-2, -1.5, 6, -1.5] })
    const [strip] = strips(following(doc, 'wall-floor', 'g', { side: 'right', width: 2 } as Partial<Follower>))
    const inside = (p: Vec2) => pointInPolygon(p, strip.nodes)
    expect(inside(at(-h / 2, -h / 2))).toBe(false)
    expect(inside(at(4 + h / 2, -h / 2))).toBe(false)
    expect(inside(at(2, -0.5))).toBe(true)
    expect(inside(at(-0.2, 0.3))).toBe(true)
  })

  it('fills a room turned off the axes and no more, however deep the run on its inside face (the clip kept from throwing)', () => {
    for (const degrees of [17, 30, 45]) {
      const turn = (Math.PI / 180) * degrees
      const on = (x: number, z: number) => at(x * Math.cos(turn) - z * Math.sin(turn), x * Math.sin(turn) + z * Math.cos(turn))
      const ends = (ax: number, az: number, bx: number, bz: number): Ends => [on(ax, az).x, on(ax, az).z, on(bx, bz).x, on(bx, bz).z]
      const doc = docWith({ s: ends(0, 0, 4, 0), e: ends(4, 0, 4, 4), n: ends(4, 4, 0, 4), w: ends(0, 4, 0, 0) })
      for (const width of [2.5, 3, 5]) {
        const made = strips(following(doc, 'wall-floor', 's', { side: 'right', width, run: true } as Partial<Follower>))
        const area = made.reduce((sum, strip) => sum + Math.abs(outlineArea({ nodes: strip.nodes, bulges: strip.nodes.map(() => 0) })), 0)
        expect(area).toBeCloseTo((4 - 2 * h) ** 2, 3)
      }
    }
  })

  it('stores no point twice in a row where rounding lands two corners on one', () => {
    for (const bulge of [0.5, -0.5, 1, -1]) {
      const doc = room()
      doc.walls.s.bulge = bulge
      for (const strip of strips(following(doc, 'wall-floor', 's', { width: 1, run: true } as Partial<Follower>))) {
        const n = strip.nodes.length
        strip.nodes.forEach((p, i) => expect(p).not.toEqual(strip.nodes[(i + 1) % n]))
      }
    }
  })

  it("counts in the toast only a dormer the roof had, not the copy a new piece starts with", () => {
    const doc = following(docWith({ s: [0, 0, 10, 0], e: [10, 0, 10, 6], n: [10, 6, 0, 6], w: [0, 6, 0, 0] }), 'wall-roof', 's', { side: 'right', depth: 10, style: 'shed' } as Partial<Follower>)
    const [roof] = canopies(doc)
    const dormed = withDormer(roof, newDormer(doc, roof, at(3, 3), 'D'))
    expect(dormed).not.toBeNull()
    useHouse.getState().load(step(doc, (draft) => void (draft.roofs[roof.id] = dormed!)))
    useUI.setState({ toasts: [] })
    // A partition across the room splits the canopy in two; the dormer goes with the shed's slope.
    useHouse.getState().commit('Draw wall', (draft) => void (draft.walls.p = wall('p', [7, 0.05, 7, 5.95])))
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['Removed 1 dormer that no longer fits'])
    expect(canopies(useHouse.getState().doc).every((part) => !part.dormers?.length)).toBe(true)
  })
})
