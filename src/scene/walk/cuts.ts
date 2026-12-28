// What cut shapes leave (SPEC v14 rule 10, "Cuts", added 2026-12-12): each cut is a vertical prism, its plan outline
// (the hull round its solid seen from above) between its lowest and highest point; v50 (SPEC v50 rule 10): one the knife
// drew is met as drawn, on a floor by its own outline, on a wall as upright strips of it. A walker
// solid the prism reaches loses that space: what stays beside it keeps its full height, and what stays inside the
// outline under and over the cut keeps the heights it had there. The pieces are clipped as polygons, so every edge
// a piece has is an edge of real material, never one in open air.
import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping'
import { Vector3 } from 'three'
import { signedArea } from '../../core/geometry'
import { isHidden } from '../../core/lockFlags'
import type { FreeShape, HouseDoc, Id, Vec2 } from '../../core/types'
import { isFlat, isSloped, planOutline, standsAlong } from '../../features/shapes/flat'
import { bendStep, bent, wrapRadius } from '../../features/shapes/bend'
import { CUT_PRISM_OVERSHOOT, prismOutline, shapePose } from '../../features/shapes/geometry'
import { outlineForm } from '../../features/shapes/knife/outline'
import { surfaceUnder } from '../../features/shapes/knife/seat'
import { isGlazed } from '../../features/shapes/skylight/skylight'
import { cuttersFor, FLOOR_SKIN } from '../../features/shapes/cut/cutters'
import { area, ROOF_CELL, type Area } from './plan'
import type { Solid } from './meets'

/** A cut shape as the walker meets it. */
export interface CutPrism {
  outline: Vec2[]
  bottom: number
  top: number
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  /** v50: through a roof's slope: its heights are the whole slope's under it, so only a pitched roof takes it (meets.ts) */
  slope?: true
  /** v50: the roof it is a glazed hole in, which one stands on there as if it were whole (SPEC v50 rule 15) */
  glazed?: Id
}

/**
 * How a target takes the cuts, as its mesh does on screen. 'plain': every cut whose bounds meet it (walls, platforms,
 * solid shapes, ground floors). A slab (an upper floor, its top read as the level's floor `floor`, standing a hair
 * over it at `top`): a cut standing on the floor leaves it whole, and one ending at the floor goes through to the top
 * (slabCutters).
 */
export type CutRule = { kind: 'plain' } | { kind: 'slab'; floor: number; top: number }
export const PLAIN: CutRule = { kind: 'plain' }

/** A piece of a cut solid; `under` when it is what stays inside a cut's outline, under the cut. */
export interface CutPiece extends Solid {
  under?: true
}

/**
 * The precision a cut is read to (m). The cutter's solid is float32, so a cut drawn to end on a wall face, at the floor,
 * or WALKER_HEIGHT up reads a few nanometres off. Every number of a prism and of the clipper's pieces is snapped to
 * this grid, and a piece thinner than it is no piece.
 */
export const CUT_GRID = 1e-6
/** to the grid, as the nearest double to its decimal (so 1.8 reads 1.8, not 1.8000000000000003) */
const PER_M = Math.round(1 / CUT_GRID)
const snap = (v: number) => Math.round(v * PER_M) / PER_M + 0
const snapped = (p: Vec2): Vec2 => ({ x: snap(p.x), z: snap(p.z) })

/** How many times the clipper gave up on a solid and a cut (that solid was left whole); for tests and debugging. */
export const cutFailures = { count: 0 }

/** The convex hull of points on the plan (Andrew's monotone chain), counter-clockwise in x, z. */
function hull(points: Vec2[]): Vec2[] {
  const sorted = [...points].sort((p, q) => p.x - q.x || p.z - q.z)
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x)
  const half = (list: Vec2[]) => {
    const out: Vec2[] = []
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 1e-12) out.pop()
      out.push(p)
    }
    out.pop()
    return out
  }
  return [...half(sorted), ...half([...sorted].reverse())]
}

/** On its plan outline between two heights, with its bounds. */
function prism(outline: Vec2[], bottom: number, top: number): CutPrism {
  const [xs, zs] = [outline.map((p) => p.x), outline.map((p) => p.z)]
  return { outline, bottom: snap(bottom), top: snap(top), minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
}

/** A knife's outline in an upright face: a wall's, or let go of by one. */
export const isUpright = ({ kind, outline, rotation }: FreeShape): boolean => kind === 'prism' && outline !== undefined && rotation.pitch === 0 && rotation.roll === 0

/** the most a strip's end is off the outline's slope, metres: less than a foot or a head feels */
const STRIP_RISE = 0.05
/** and none narrower than this: a side leaning a hair off upright is one strip, not a hundred, metres */
const STRIP_WIDTH = 0.02

/**
 * The open strips of an outline drawn on an upright face: between two of its corners across, and as narrow as its slopes
 * ask (v50: no wider than `widest`), each open from the higher end of the edge under it to the lower end of the one over it.
 */
export function outlineStrips(points: readonly Vec2[], widest = Infinity): { from: number; to: number; bottom: number; top: number }[] {
  const across = [...new Set(points.map((p) => snap(p.x)))].sort((a, b) => a - b)
  return across.slice(1).flatMap((right, i) => {
    const left = across[i]
    const middle = (left + right) / 2
    const crossed = points.flatMap((p, k) => {
      const q = points[(k + 1) % points.length]
      return p.x < middle === q.x < middle ? [] : [{ at: (x: number) => p.z + ((q.z - p.z) * (x - p.x)) / (q.x - p.x), rise: Math.abs(((q.z - p.z) * (right - left)) / (q.x - p.x)) }]
    })
    const edges = crossed.sort((a, b) => a.at(middle) - b.at(middle))
    const n = Math.max(1, Math.ceil((right - left) / widest - 1e-6), Math.min(Math.ceil((right - left) / STRIP_WIDTH - 1e-6), Math.ceil(Math.max(...edges.map((edge) => edge.rise)) / STRIP_RISE - 1e-6)))
    return Array.from({ length: n }, (_, k) => [left + ((right - left) * k) / n, left + ((right - left) * (k + 1)) / n]).flatMap(([from, to]) =>
      edges.flatMap((low, j) => {
        if (j % 2 === 1) return []
        const high = edges[j + 1]
        const [bottom, top] = [Math.max(low.at(from), low.at(to)), Math.min(high.at(from), high.at(to))]
        return top - bottom > CUT_GRID ? [{ from, to, bottom, top }] : []
      }),
    )
  })
}

/** the widest a bent prism's strip is, as a share of its radius: its chords are under 2 mm off the arc at 1 m */
const BENT_STRIP = 0.12

/**
 * A prism the knife drew on a wall, as the walker meets it, from `near` to `far` out of its face: one prism for each strip
 * of its outline, v50: round a curved wall's arc.
 */
export function wallStrips(doc: HouseDoc, shape: FreeShape, near = -shape.size.z, far = CUT_PRISM_OVERSHOOT): CutPrism[] {
  const pose = shapePose(doc, shape)
  const base = new Vector3().setFromMatrixPosition(pose).y
  const points = prismOutline(shape.outline!).map(({ x, y }) => ({ x, z: y }))
  const radius = shape.bend === undefined ? null : wrapRadius(shape.bend, shape.size.x)
  const place = (u: number, d: number): Vec2 => {
    const { x, z } = radius === null ? { x: u, z: d } : bent(u, d, radius)
    const p = new Vector3(x, 0, z).applyMatrix4(pose)
    return snapped({ x: p.x, z: p.z })
  }
  const widest = radius === null ? undefined : Math.max(bendStep(radius), Math.abs(radius) * BENT_STRIP)
  return outlineStrips(points, widest).map(({ from, to, bottom, top }) => prism([place(from, near), place(to, near), place(to, far), place(from, far)], base + bottom, base + top))
}

/** Whether there is glass in it as drawn: none where the shape is hidden, which its hole is not. */
const hasPane = (doc: HouseDoc, shape: FreeShape): boolean => isGlazed(shape) && !isHidden(doc, 'shape', shape)

/**
 * A hole through a roof's slope: open to a body only where it is both at the slab's top and at its underside, which one
 * square to the slope has further up. A cut that does not go through, or has glass in it, opens nothing.
 */
function slopeOpening(doc: HouseDoc, shape: FreeShape, bottom: number, top: number): CutPrism[] {
  const surface = shape.through && !hasPane(doc, shape) ? surfaceUnder(doc, shape) : null
  if (!surface?.slope || typeof surface.into !== 'number') return []
  // The roof is read in squares, each as low and as high as at its furthest corner: past the cut's own ends by as much.
  const more = Math.hypot(surface.slope.g.x, surface.slope.g.z) * ROOF_CELL * Math.SQRT2
  const over = planOutline(shape)
  const way = standsAlong(shape)
  const under = over.map((p) => ({ x: p.x - way.x * (surface.into as number), z: p.z - way.z * (surface.into as number) }))
  try {
    return pieces(polygonClipping.intersection([ring(over)], [ring(under)])).map(({ outline }) => ({ ...prism(outline, bottom - more, top + more), slope: true as const }))
  } catch {
    cutFailures.count++
    return []
  }
}

const prisms = new WeakMap<HouseDoc, CutPrism[]>()

/**
 * The house's cut shapes as prisms: exactly the cutters the screen cuts with (every cut shape of the stored house,
 * hidden ones too, as the cut store has them; repeats never copy a cut).
 */
export function cutPrisms(doc: HouseDoc): CutPrism[] {
  let found = prisms.get(doc)
  if (found) return found
  found = cuttersFor(doc).flatMap((cutter) => {
    // The house's own: a kept cutter has the shape as it was when its solid last changed, which its glass is no part of.
    const shape = doc.shapes[cutter.id]
    if (isSloped(shape)) return slopeOpening(doc, shape, cutter.box.min.y, cutter.box.max.y)
    if (isFlat(shape)) return [{ ...prism(planOutline(shape).map(snapped), cutter.box.min.y, cutter.box.max.y), ...(hasPane(doc, shape) ? { glazed: shape.host!.id } : {}) }]
    if (isUpright(shape) && (shape.bend !== undefined || outlineForm(shape.outline!) !== 'rectangle')) return wallStrips(doc, shape)
    const position = cutter.geometry.getAttribute('position')
    const points: Vec2[] = []
    for (let i = 0; i < position.count; i++) points.push(snapped({ x: position.getX(i), z: position.getZ(i) }))
    const outline = hull(points)
    if (outline.length < 3) return []
    const { min, max } = cutter.box
    return [{ outline, bottom: snap(min.y), top: snap(max.y), minX: snap(min.x), maxX: snap(max.x), minZ: snap(min.z), maxZ: snap(max.z) }]
  })
  prisms.set(doc, found)
  return found
}

const ring = (points: readonly Vec2[]) => points.map((p): [number, number] => [snap(p.x), snap(p.z)])
const asPolygon = (solid: Solid): Polygon => [ring(solid.outline), ...solid.holes.map(ring)]
const SLIVER = 1e-8

/**
 * Whether a ring has width: its area over half its perimeter (a strip's width, near enough) is at least CUT_GRID. A
 * film along an edge has next to no area however long it is, so area alone cannot tell it.
 */
function hasWidth(points: readonly Vec2[]): boolean {
  if (points.length < 3) return false
  let perimeter = 0
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length]
    perimeter += Math.hypot(q.x - p.x, q.z - p.z)
  })
  const surface = Math.abs(signedArea(points))
  return surface > SLIVER && (2 * surface) / perimeter >= CUT_GRID
}

/** The clipper's pieces as outlines with holes (its rings repeat their first point), snapped to the grid. */
function pieces(result: MultiPolygon): { outline: Vec2[]; holes: Vec2[][] }[] {
  const back = (r: [number, number][]) => {
    const points: Vec2[] = []
    for (const [x, z] of r.slice(0, -1)) {
      const p = snapped({ x, z })
      const last = points.at(-1)
      if (!last || last.x !== p.x || last.z !== p.z) points.push(p)
    }
    if (points.length > 1 && points[0].x === points.at(-1)!.x && points[0].z === points.at(-1)!.z) points.pop()
    return points
  }
  return result
    .map(([outer, ...inner]) => ({ outline: back(outer), holes: inner.map(back).filter(hasWidth) }))
    .filter(({ outline }) => hasWidth(outline))
}

type Bounds = Pick<Area, 'minX' | 'maxX' | 'minZ' | 'maxZ'>
const reaches = (s: Bounds, c: Bounds) => !(c.maxX <= s.minX || c.minX >= s.maxX || c.maxZ <= s.minZ || c.minZ >= s.maxZ)

/** v55: where two solids lie over each other on the plan; all of the first one when the clipper gives up. */
export function shared(a: Solid, b: Solid): Area[] {
  if (!reaches(a, b)) return []
  try {
    return pieces(polygonClipping.intersection(asPolygon(a), asPolygon(b))).map((p) => area(p.outline, p.holes))
  } catch {
    cutFailures.count++
    return [a]
  }
}
/** a piece less tall than this is none */
const EPS = CUT_GRID

/** One solid less one cut: the same solid when the cut misses it. */
function cutOnce(solid: CutPiece, cut: CutPrism, rule: CutRule): CutPiece[] {
  if (!reaches(solid, cut)) return [solid]
  const { bottom } = cut
  let { top } = cut
  if (rule.kind === 'slab') {
    // A cut standing on the floor does not reach the slab; one ending at the floor goes right through it.
    if (bottom >= rule.floor - FLOOR_SKIN) return [solid]
    if (top >= rule.floor - FLOOR_SKIN && top <= rule.top + FLOOR_SKIN) top = Infinity
  }
  if (top <= solid.bottom + EPS || bottom >= solid.top - EPS) return [solid]
  const subject = asPolygon(solid)
  const knife: Polygon = [ring(cut.outline)]
  let beside: MultiPolygon
  let inside: MultiPolygon
  try {
    beside = polygonClipping.difference(subject, knife)
    inside = polygonClipping.intersection(subject, knife)
  } catch {
    // The clipper gave up on this pair: the solid stays whole rather than vanish, and it is counted.
    cutFailures.count++
    return [solid]
  }
  const out: CutPiece[] = pieces(beside).map((p) => ({ ...area(p.outline, p.holes), bottom: solid.bottom, top: solid.top, ...(solid.under ? { under: true } : {}) }))
  for (const p of pieces(inside)) {
    if (bottom > solid.bottom + EPS) out.push({ ...area(p.outline, p.holes), bottom: solid.bottom, top: bottom, under: true })
    if (top < solid.top - EPS) out.push({ ...area(p.outline, p.holes), bottom: top, top: solid.top, ...(solid.under ? { under: true } : {}) })
  }
  return out
}

/** What the cuts leave of a solid, taken as `rule` says; the solid itself, alone, when none reaches it. */
export function cutSolid(solid: Solid, cuts: readonly CutPrism[], rule: CutRule = PLAIN): CutPiece[] {
  let parts: CutPiece[] = [solid]
  for (const cut of cuts) {
    if (!reaches(solid, cut)) continue
    parts = parts.flatMap((part) => cutOnce(part, cut, rule))
  }
  return parts
}
