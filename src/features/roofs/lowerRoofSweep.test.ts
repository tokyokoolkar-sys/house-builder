// v49 phase 4 (round 2 Q5, round 3 Q3), swept: a low roof's edge on x = 0 stands along a taller wall, a wall of the
// level above, from z = 0 to z = L. Its corners vary (sharp, square, obtuse, all but straight, turning out), and so
// does the wall: the corner of a tall block (joined), a wall standing alone (free), or one running on past both ends.
// Measured as areas on the plan, not samples: no slope inside the taller walls or behind them, none past the face
// outside the drawn outline, and none of the roof over the low room lost.
import polygonClipping, { type MultiPolygon, type Pair, type Polygon } from 'polygon-clipping'
import { describe, expect, it } from 'vitest'
import { levelTop } from '../../core/levels'
import '../../core/pick'
import type { HouseDoc, RoofShape, RoofStyle, Vec2 } from '../../core/types'
import { docWith, wall } from '../walls/testDocs'
import { beamsOf } from './beams'
import { asMansard } from './mansard'
import { raisedRuns } from './raised'
import { roofFacesOf } from './roofEdges'
import { roofGeometry, roofPlaneFaces } from './roofGeometry'
import { newRoof } from './room'
import { toolChoices } from './toolChoices'

/** the taller wall's face toward the low roof, and its far face */
const [FACE, BACK] = [-0.075, 0.075]
/** further than any roof here reaches */
const FAR = 50
/** m²: what of an area is nothing (the clipper's grid is 0.1 mm) */
const NONE = 1e-5

type Ends = [number, number, number, number]
type Upper = 'joined' | 'free' | 'runs on'

interface Corner {
  name: string
  nodes: Vec2[]
  /** the edge along the wall, from (0, 0) to (0, length) */
  edge: number
  length: number
  /** the outline turns out at the edge's far end, onto the block's north side (a U round it) */
  turnsOut: boolean
}

const CORNERS: Corner[] = [
  { name: 'a 59° corner', nodes: [{ x: -5, z: 3 }, { x: 0, z: 0 }, { x: 0, z: 6 }, { x: -5, z: 6 }], edge: 1, length: 6, turnsOut: false },
  { name: 'a square corner', nodes: [{ x: -5, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 6 }, { x: -5, z: 6 }], edge: 1, length: 6, turnsOut: false },
  { name: 'a 120° corner', nodes: [{ x: -5, z: -2.887 }, { x: 0, z: 0 }, { x: 0, z: 6 }, { x: -5, z: 6 }], edge: 1, length: 6, turnsOut: false },
  { name: 'a 59° corner at the far end', nodes: [{ x: -5, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 6 }, { x: -5, z: 3 }], edge: 1, length: 6, turnsOut: false },
  { name: 'a 170° corner', nodes: [{ x: -5, z: -2.954 }, { x: -0.521, z: -2.954 }, { x: 0, z: 0 }, { x: 0, z: 6 }, { x: -5, z: 6 }], edge: 2, length: 6, turnsOut: false },
  // An L: not convex, but square at both ends of the edge on the wall.
  { name: 'an L, square at both ends', nodes: [{ x: -6, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 3 }, { x: -3, z: 3 }, { x: -3, z: 6 }, { x: -6, z: 6 }], edge: 1, length: 3, turnsOut: false },
  // The low roof wraps the block's west and north sides: x = 0 from z = 0 to 3, then z = 3 from x = 0 to 5.
  { name: 'a corner turning out', nodes: [{ x: -5, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 3 }, { x: 5, z: 3 }, { x: 5, z: 6 }, { x: -5, z: 6 }], edge: 1, length: 3, turnsOut: true },
]

/** The block's walls (its west wall on x = 0), one wall standing alone, or one running 3 m past both ends. */
function upperWalls(upper: Upper, length: number): Ends[] {
  if (upper === 'free') return [[0, 0, 0, length]]
  if (upper === 'runs on') return [[0, -3, 0, length + 3]]
  return [[0, 0, 0, length], [0, length, 5, length], [5, length, 5, 0], [5, 0, 0, 0]]
}

/** `below`: the thickness of walls standing under the roof's other edges (0: none, each edge on half a plain wall). */
function house(corner: Corner, upper: Upper, style: RoofStyle, patch: Partial<RoofShape>, overhang: number, below = 0): HouseDoc {
  const doc = docWith({})
  doc.levels = [{ id: 'ground', height: 3 }, { id: 'l1', height: 2.8 }]
  upperWalls(upper, corner.length).forEach((line, i) => (doc.walls[`u${i}`] = { ...wall(`u${i}`, line), levelId: 'l1' }))
  if (below > 0)
    corner.nodes.forEach((a, k) => {
      const b = corner.nodes[(k + 1) % corner.nodes.length]
      if (k !== corner.edge && !(corner.turnsOut && upper === 'joined' && k === corner.edge + 1)) doc.walls[`g${k}`] = { ...wall(`g${k}`, [a.x, a.z, b.x, b.z]), thickness: below }
    })
  const made = newRoof('r', { nodes: corner.nodes, bulges: corner.nodes.map(() => 0) }, { ...toolChoices(), levelId: 'ground', style })
  doc.roofs.r = { ...(style === 'mansard' ? asMansard(made) : made), overhangs: corner.nodes.map(() => overhang), ...patch }
  return doc
}

function withoutUpstairs(doc: HouseDoc): HouseDoc {
  const bare = structuredClone(doc)
  for (const id of Object.keys(bare.walls)) if (bare.walls[id].levelId === 'l1') delete bare.walls[id]
  return bare
}

// On a nanometre grid: the clipper loses its way on corners a float's last bit apart.
const nm = (v: number) => Math.round(v * 1e9) / 1e9
const ring = (points: readonly Vec2[]): Pair[] => [...points, points[0]].map((p) => [nm(p.x), nm(p.z)])
const box = (x0: number, z0: number, x1: number, z1: number): Polygon => [[[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]]]
const ringArea = (points: readonly Pair[]) => Math.abs(points.reduce((sum, [x, z], k) => sum + (x * points[(k + 1) % points.length][1] - points[(k + 1) % points.length][0] * z), 0) / 2)
const area = (shape: MultiPolygon) => shape.reduce((sum, [outer, ...holes]) => sum + ringArea(outer) - holes.reduce((h, hole) => h + ringArea(hole), 0), 0)

/** The roof's slopes on the plan, face by face: they tile it, meeting only along their edges. */
function slopes(doc: HouseDoc): Polygon[] {
  const roof = doc.roofs.r
  return (roofPlaneFaces(roof, levelTop(doc, 'ground'), roofFacesOf(doc, roof)) ?? []).map((face): Polygon => [ring(face.polygon)])
}

/**
 * How much of the slopes lies in `region`, face by face (the clipper cannot always join them into one). Where a corner of
 * the region lies exactly on a side of a face, the clipper can lose its way: that face is measured 10 nm aside.
 */
const within = (faces: readonly Polygon[], region: MultiPolygon) =>
  faces.reduce((sum, face) => {
    try {
      return sum + area(polygonClipping.intersection(face, region))
    } catch {
      return sum + area(polygonClipping.intersection([face[0].map(([x, z]): Pair => [x + 1e-8, z + 1.3e-8])], region))
    }
  }, 0)

/** Where nothing of the roof may be: the taller walls and the room behind them (along a lone wall, all of its far side). */
function forbidden(corner: Corner, upper: Upper): MultiPolygon {
  const L = corner.length
  if (upper === 'joined') return [box(FACE, FACE, 5 + BACK, L + BACK)]
  const [z0, z1] = upper === 'free' ? [0, L] : [-3, L + 3]
  // Past a corner turning out, the lone wall's far side is under the next edge's own eave: only the wall itself.
  if (corner.turnsOut) return [box(FACE, z0, BACK, z1)]
  return [box(FACE, z0, FAR, z1)]
}

/**
 * Past the face and outside the drawn outline: the eaves there stop at the face. Where the outline turns out, the next
 * edge's eave past it is its own: only the square corner's side, and (along a lone wall) the edge's own eave.
 */
function pastFace(corner: Corner, upper: Upper): MultiPolygon {
  const outline: Polygon = [ring(corner.nodes)]
  if (!corner.turnsOut) return polygonClipping.difference(box(FACE, -FAR, FAR, FAR), outline)
  return polygonClipping.difference(upper === 'joined' ? box(FACE, -FAR, FAR, 0) : polygonClipping.union(box(FACE, -FAR, FAR, 0), box(FACE, 0, 0.3, 2)), outline)
}

/** Before the face and outside the drawn outline: eaves that stay as they were. */
const beforeFace = (corner: Corner): MultiPolygon => polygonClipping.difference(box(-FAR, -FAR, FACE, FAR), [ring(corner.nodes)])

interface Case {
  corner: Corner
  upper: Upper
  style: RoofStyle
  patch: Partial<RoofShape>
  overhang: number
  below: number
}

const QUAD_STYLES: [string, RoofStyle, Partial<RoofShape>][] = [
  ['hip', 'hip', {}],
  ['mansard', 'mansard', {}],
  ['shed high on the wall', 'shed', { highEdge: 1 }],
  ['shed, its side on the wall', 'shed', { highEdge: 0 }],
  ['shed low on the wall', 'shed', { highEdge: 3 }],
  ['butterfly along the first edge', 'butterfly', { ridgeAlongFirstEdge: true }],
  ['butterfly across', 'butterfly', { ridgeAlongFirstEdge: false }],
]
const ANY_STYLES = QUAD_STYLES.slice(0, 2)
const GABLES: [string, RoofStyle, Partial<RoofShape>][] = [
  ['gable along the first edge', 'gable', { ridgeAlongFirstEdge: true }],
  ['gable across', 'gable', { ridgeAlongFirstEdge: false }],
]

const CASES: [string, Case][] = []
for (const corner of CORNERS)
  for (const upper of ['joined', 'free', 'runs on'] as Upper[]) {
    // A wall running on past a corner turning out would stand over the low roof's own room.
    if (corner.turnsOut && upper === 'runs on') continue
    const styles = corner.nodes.length === 4 ? [...QUAD_STYLES, ...(corner.name === 'a square corner' ? GABLES : [])] : ANY_STYLES
    for (const [label, style, patch] of styles) {
      for (const overhang of [0, 0.3, 1]) CASES.push([`${label} at ${corner.name}, the wall ${upper}, overhang ${overhang}`, { corner, upper, style, patch, overhang, below: 0 }])
      // Its other edges on walls 0.3 m thick: their eaves reach out from those walls' faces.
      CASES.push([`${label} at ${corner.name}, the wall ${upper}, overhang 0.3, on walls 0.3 m thick`, { corner, upper, style, patch, overhang: 0.3, below: 0.3 }])
    }
  }

describe('a low roof stops at a taller wall, at any corner and however the wall ends (the phase 4 sweep)', () => {
  it.each(CASES)('%s', (_, { corner, upper, style, patch, overhang, below }) => {
    const doc = house(corner, upper, style, patch, overhang, below)
    const faces = roofFacesOf(doc, doc.roofs.r)
    const turnsOut = corner.turnsOut && upper === 'joined'
    const stopped = corner.nodes.map((_, i) => (i === corner.edge || (turnsOut && i === corner.edge + 1) ? FACE : null))
    expect(faces?.map((face) => (face.stop === undefined ? null : +face.stop.toFixed(9)))).toEqual(stopped)

    const roof = slopes(doc)
    const clear = forbidden(corner, upper)
    expect(within(roof, clear)).toBeLessThan(NONE)
    const past = pastFace(corner, upper)
    if (past.length) expect(within(roof, past)).toBeLessThan(NONE)
    // Over the low room, clear of the taller walls, the roof covers what it did with the level above gone.
    const room = polygonClipping.difference([ring(corner.nodes)], clear)
    const bare = slopes(withoutUpstairs(doc))
    expect(Math.abs(within(bare, room) - within(roof, room))).toBeLessThan(NONE)
    // Nor is any eave before the face cut back.
    const before = beforeFace(corner)
    expect(Math.abs(within(bare, before) - within(roof, before))).toBeLessThan(NONE)

    // Nothing of the mesh (slopes, ends, slab) inside the room behind the wall.
    const position = roofGeometry(doc.roofs.r, levelTop(doc, 'ground'), false, undefined, raisedRuns(doc, doc.roofs.r), [], faces).getAttribute('position').array
    const L = corner.length
    const [x1, z0, z1] = upper === 'joined' ? [5 - BACK, BACK, L - BACK] : upper === 'free' ? [FAR, 0, L] : [FAR, -3, L + 3]
    const behind: number[][] = []
    if (!corner.turnsOut || upper === 'joined')
      for (let k = 0; k < position.length; k += 3) {
        const [x, z] = [position[k], position[k + 2]]
        if (x > BACK + 1e-6 && x < x1 && z > z0 + 1e-6 && z < z1 - 1e-6) behind.push([x, z])
      }
    expect(behind).toEqual([])
  })

  it.each(CASES.filter(([, c]) => c.overhang === 0.3 && (!c.corner.turnsOut || c.upper === 'joined')))('keeps its beams short of the face: %s', (_, { corner, upper, style, patch, overhang, below }) => {
    const doc = house(corner, upper, style, { ...patch, beams: { spacing: 0.6, size: 0.15 } } as Partial<RoofShape>, overhang, below)
    const beams = beamsOf(doc, doc.roofs.r)
    const on = beams.flatMap((beam) => [beam.a, beam.b]).filter((p) => p.z > -0.075 + 1e-6 && p.z < corner.length + 0.075 - 1e-6)
    expect(Math.max(-Infinity, ...on.map((p) => p.x))).toBeLessThanOrEqual(FACE + 1e-9)
  })

  it.each([['shed', { highEdge: 1 }], ['gable', { ridgeAlongFirstEdge: false }]] as [RoofStyle, Partial<RoofShape>][])(
    'leaves a %s drawn flat (off four points) as it was: no stop, no end walls, no beams moved',
    (style, patch) => {
      const doc = house(CORNERS[4], 'joined', style, { ...patch, beams: { spacing: 0.6, size: 0.15 } } as Partial<RoofShape>, 0.3)
      const bare = withoutUpstairs(doc)
      expect(roofFacesOf(doc, doc.roofs.r)).toBeUndefined()
      expect(raisedRuns(doc, doc.roofs.r)).toEqual(raisedRuns(bare, bare.roofs.r))
      expect(beamsOf(doc, doc.roofs.r)).toEqual(beamsOf(bare, bare.roofs.r))
    },
  )
})
