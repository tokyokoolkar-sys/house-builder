// The cases of the v49 phase 4 sweep (lowerRoofSweep.test.ts, lowerRoofSweep.turned.test.ts), and its checks.
// v49 phase 4 (round 2 Q5, round 3 Q3), swept: a low roof's edge on x = 0 stands along a taller wall, a wall of the
// level above, from z = 0 to z = L. Its corners vary (sharp, square, obtuse, all but straight, turning out), and so
// does the wall: the corner of a tall block (joined), a wall standing alone (free), or one running on past both ends.
// Measured as areas on the plan, not samples: no slope inside the taller walls or behind them, none past the face
// outside the drawn outline, and none of the roof over the low room lost.
import polygonClipping, { type MultiPolygon, type Pair, type Polygon } from 'polygon-clipping'
import { expect, it } from 'vitest'
import { isSimplePolygon } from '../../core/geometry'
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
export const [FACE, BACK] = [-0.075, 0.075]
/** further than any roof here reaches */
export const FAR = 50
/** m²: what of an area is nothing (the clipper's grid is 0.1 mm) */
export const NONE = 1e-5
/**
 * m²: the same, off the axes. There the grid rounds the cut's slanted sides by up to half a cell, and only its corners
 * are put back exactly: slivers of up to about 1 cm² come and go along a few metres of cut.
 */
export const NONE_TURNED = 2e-4

export type Ends = [number, number, number, number]
export type Upper = 'joined' | 'free' | 'runs on'

export interface Corner {
  name: string
  nodes: Vec2[]
  /** the edge along the wall, from (0, 0) to (0, length) */
  edge: number
  length: number
  /** the outline turns out at the edge's far end, onto the block's north side (a U round it) */
  turnsOut: boolean
}

export const CORNERS: Corner[] = [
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
export function upperWalls(upper: Upper, length: number): Ends[] {
  if (upper === 'free') return [[0, 0, 0, length]]
  if (upper === 'runs on') return [[0, -3, 0, length + 3]]
  return [[0, 0, 0, length], [0, length, 5, length], [5, length, 5, 0], [5, 0, 0, 0]]
}

/** A point turned `angle` (radians) about the origin. */
export const turned = (p: Vec2, angle: number): Vec2 => ({ x: p.x * Math.cos(angle) - p.z * Math.sin(angle), z: p.x * Math.sin(angle) + p.z * Math.cos(angle) })

/**
 * The house, turned `angle` about the origin. `overhang`: one for every edge, or each edge's own; `below`: the thickness
 * of walls standing under the roof's other edges, one for all or each edge's own (0: none, the edge on half a plain wall).
 */
export function house(corner: Corner, upper: Upper, style: RoofStyle, patch: Partial<RoofShape>, overhang: number | number[], below: number | number[] = 0, angle = 0): HouseDoc {
  const doc = docWith({})
  doc.levels = [{ id: 'ground', height: 3 }, { id: 'l1', height: 2.8 }]
  const line = ([x0, z0, x1, z1]: Ends): Ends => {
    const [a, b] = [turned({ x: x0, z: z0 }, angle), turned({ x: x1, z: z1 }, angle)]
    return [a.x, a.z, b.x, b.z]
  }
  upperWalls(upper, corner.length).forEach((ends, i) => (doc.walls[`u${i}`] = { ...wall(`u${i}`, line(ends)), levelId: 'l1' }))
  corner.nodes.forEach((a, k) => {
    const b = corner.nodes[(k + 1) % corner.nodes.length]
    const thickness = typeof below === 'number' ? below : below[k]
    if (thickness > 0 && k !== corner.edge && !(corner.turnsOut && upper === 'joined' && k === corner.edge + 1)) doc.walls[`g${k}`] = { ...wall(`g${k}`, line([a.x, a.z, b.x, b.z])), thickness }
  })
  const nodes = corner.nodes.map((p) => turned(p, angle))
  const made = newRoof('r', { nodes, bulges: nodes.map(() => 0) }, { ...toolChoices(), levelId: 'ground', style })
  doc.roofs.r = { ...(style === 'mansard' ? asMansard(made) : made), overhangs: nodes.map((_, k) => (typeof overhang === 'number' ? overhang : overhang[k])), ...patch }
  return doc
}

export function withoutUpstairs(doc: HouseDoc): HouseDoc {
  const bare = structuredClone(doc)
  for (const id of Object.keys(bare.walls)) if (bare.walls[id].levelId === 'l1') delete bare.walls[id]
  return bare
}

// On a nanometre grid: the clipper loses its way on corners a float's last bit apart.
export const nm = (v: number) => Math.round(v * 1e9) / 1e9
export const ring = (points: readonly Vec2[]): Pair[] => [...points, points[0]].map((p) => [nm(p.x), nm(p.z)])
export const box = (x0: number, z0: number, x1: number, z1: number): Polygon => [[[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]]]
export const ringArea = (points: readonly Pair[]) => Math.abs(points.reduce((sum, [x, z], k) => sum + (x * points[(k + 1) % points.length][1] - points[(k + 1) % points.length][0] * z), 0) / 2)
export const area = (shape: MultiPolygon) => shape.reduce((sum, [outer, ...holes]) => sum + ringArea(outer) - holes.reduce((h, hole) => h + ringArea(hole), 0), 0)

/** The roof's slopes on the plan, face by face (they tile it, meeting only along their edges), turned back `angle`. */
export function slopes(doc: HouseDoc, angle = 0): Polygon[] {
  const roof = doc.roofs.r
  return (roofPlaneFaces(roof, levelTop(doc, 'ground'), roofFacesOf(doc, roof)) ?? []).map((face): Polygon => [ring(face.polygon.map((p) => turned(p, -angle)))])
}

/**
 * How much of the slopes lies in `region`, face by face (the clipper cannot always join them into one). Where a corner of
 * the region lies exactly on a side of a face, the clipper can lose its way: that face is measured 10 nm aside.
 */
export const within = (faces: readonly Polygon[], region: MultiPolygon) =>
  faces.reduce((sum, face) => {
    try {
      return sum + area(polygonClipping.intersection(face, region))
    } catch {
      return sum + area(polygonClipping.intersection([face[0].map(([x, z]): Pair => [x + 1e-8, z + 1.3e-8])], region))
    }
  }, 0)

/** Where nothing of the roof may be: the taller walls and the room behind them (along a lone wall, all of its far side). */
export function forbidden(corner: Corner, upper: Upper): MultiPolygon {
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
export function pastFace(corner: Corner, upper: Upper): MultiPolygon {
  const outline: Polygon = [ring(corner.nodes)]
  if (!corner.turnsOut) return polygonClipping.difference(box(FACE, -FAR, FAR, FAR), outline)
  return polygonClipping.difference(upper === 'joined' ? box(FACE, -FAR, FAR, 0) : polygonClipping.union(box(FACE, -FAR, FAR, 0), box(FACE, 0, 0.3, 2)), outline)
}

/** Before the face and outside the drawn outline: eaves that stay as they were. */
export const beforeFace = (corner: Corner): MultiPolygon => polygonClipping.difference(box(-FAR, -FAR, FACE, FAR), [ring(corner.nodes)])

export interface Case {
  corner: Corner
  upper: Upper
  style: RoofStyle
  patch: Partial<RoofShape>
  overhang: number | number[]
  below: number | number[]
  /** the whole house turned this far about the origin (radians) */
  angle: number
}

export const QUAD_STYLES: [string, RoofStyle, Partial<RoofShape>][] = [
  ['hip', 'hip', {}],
  ['mansard', 'mansard', {}],
  ['shed high on the wall', 'shed', { highEdge: 1 }],
  ['shed, its side on the wall', 'shed', { highEdge: 0 }],
  ['shed low on the wall', 'shed', { highEdge: 3 }],
  ['butterfly along the first edge', 'butterfly', { ridgeAlongFirstEdge: true }],
  ['butterfly across', 'butterfly', { ridgeAlongFirstEdge: false }],
]
export const ANY_STYLES = QUAD_STYLES.slice(0, 2)
export const GABLES: [string, RoofStyle, Partial<RoofShape>][] = [
  ['gable along the first edge', 'gable', { ridgeAlongFirstEdge: true }],
  ['gable across', 'gable', { ridgeAlongFirstEdge: false }],
]

export const CASES: [string, Case][] = []
for (const corner of CORNERS)
  for (const upper of ['joined', 'free', 'runs on'] as Upper[]) {
    // A wall running on past a corner turning out would stand over the low roof's own room.
    if (corner.turnsOut && upper === 'runs on') continue
    const styles = corner.nodes.length === 4 ? [...QUAD_STYLES, ...(corner.name === 'a square corner' ? GABLES : [])] : ANY_STYLES
    for (const [label, style, patch] of styles) {
      for (const overhang of [0, 0.3, 1]) CASES.push([`${label} at ${corner.name}, the wall ${upper}, overhang ${overhang}`, { corner, upper, style, patch, overhang, below: 0, angle: 0 }])
      // Its other edges on walls 0.3 m thick: their eaves reach out from those walls' faces.
      CASES.push([`${label} at ${corner.name}, the wall ${upper}, overhang 0.3, on walls 0.3 m thick`, { corner, upper, style, patch, overhang: 0.3, below: 0.3, angle: 0 }])
      // Turned off the axes, each edge its own overhang and the walls beside the edge each their own thickness.
      const count = corner.nodes.length
      const overhangs = corner.nodes.map((_, k) => [0.15, 0.6, 0.35, 0.9, 0.25, 0.5][k])
      const below = corner.nodes.map((_, k) => (k === (corner.edge + count - 1) % count ? 0.3 : k === (corner.edge + 1) % count ? 0.2 : 0.25))
      CASES.push([`${label} at ${corner.name}, the wall ${upper}, turned 17°`, { corner, upper, style, patch, overhang: 0.3, below: 0, angle: (17 * Math.PI) / 180 }])
      CASES.push([`${label} at ${corner.name}, the wall ${upper}, turned 17°, uneven overhangs and walls`, { corner, upper, style, patch, overhang: overhangs, below, angle: (17 * Math.PI) / 180 }])
    }
  }

/** The sweep's checks on `cases`: the stops, the areas, the mesh, the beams. */
export function sweep(cases: [string, Case][]) {
  it.each(cases)('%s', (_, { corner, upper, style, patch, overhang, below, angle }) => {
    const doc = house(corner, upper, style, patch, overhang, below, angle)
    const faces = roofFacesOf(doc, doc.roofs.r)
    const none = angle ? NONE_TURNED : NONE
    const turnsOut = corner.turnsOut && upper === 'joined'
    const stopped = corner.nodes.map((_, i) => (i === corner.edge || (turnsOut && i === corner.edge + 1) ? FACE : null))
    expect(faces?.map((face) => (face.stop === undefined ? null : +face.stop.toFixed(9)))).toEqual(stopped)

    // Every face one simple ring.
    const planes = roofPlaneFaces(doc.roofs.r, levelTop(doc, 'ground'), faces) ?? []
    expect(planes.filter((face) => !isSimplePolygon(face.polygon)).map((face) => face.polygon)).toEqual([])
    const roof = slopes(doc, angle)
    const clear = forbidden(corner, upper)
    expect(within(roof, clear)).toBeLessThan(none)
    const past = pastFace(corner, upper)
    if (past.length) expect(within(roof, past)).toBeLessThan(none)
    // Over the low room, clear of the taller walls, the roof covers what it did with the level above gone.
    const room = polygonClipping.difference([ring(corner.nodes)], clear)
    const bare = slopes(withoutUpstairs(doc), angle)
    expect(Math.abs(within(bare, room) - within(roof, room))).toBeLessThan(none)
    // Nor is any eave before the face cut back.
    const before = beforeFace(corner)
    expect(Math.abs(within(bare, before) - within(roof, before))).toBeLessThan(none)

    // Nothing of the mesh (slopes, ends, slab) inside the room behind the wall.
    const position = roofGeometry(doc.roofs.r, levelTop(doc, 'ground'), false, undefined, raisedRuns(doc, doc.roofs.r), [], faces).getAttribute('position').array
    const L = corner.length
    const [x1, z0, z1] = upper === 'joined' ? [5 - BACK, BACK, L - BACK] : upper === 'free' ? [FAR, 0, L] : [FAR, -3, L + 3]
    const behind: number[][] = []
    if (!corner.turnsOut || upper === 'joined')
      for (let k = 0; k < position.length; k += 3) {
        const { x, z } = turned({ x: position[k], z: position[k + 2] }, -angle)
        if (x > BACK + 1e-6 && x < x1 && z > z0 + 1e-6 && z < z1 - 1e-6) behind.push([x, z])
      }
    expect(behind).toEqual([])
  })

  it.each(cases.filter(([, c]) => c.overhang !== 0 && c.overhang !== 1 && (!c.corner.turnsOut || c.upper === 'joined')))('keeps its beams short of the face: %s', (_, { corner, upper, style, patch, overhang, below, angle }) => {
    const doc = house(corner, upper, style, { ...patch, beams: { spacing: 0.6, size: 0.15 } } as Partial<RoofShape>, overhang, below, angle)
    const beams = beamsOf(doc, doc.roofs.r)
    const on = beams.flatMap((beam) => [turned(beam.a, -angle), turned(beam.b, -angle)]).filter((p) => p.z > -0.075 + 1e-6 && p.z < corner.length + 0.075 - 1e-6)
    // Off the axes, within a cell of the clipper's grid.
    expect(Math.max(-Infinity, ...on.map((p) => p.x))).toBeLessThanOrEqual(FACE + (angle ? 1e-4 : 1e-9))
  })

}
