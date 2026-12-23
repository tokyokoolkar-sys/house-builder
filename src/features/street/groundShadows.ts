// v45 (SPEC v45 phase E, E1..E6): the neighbours' shadows on the ground in the New look, as flat shapes cast along the
// sun. Pure: the shapes from the street model, our lot and the sun; the mesh from the shapes.
import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping'
import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three'
import type { Lot } from '../../core/types'
import { sunFade } from '../../scene/sky/sunLight'
import type { Street } from '../site/street'
import type { Part, Point } from './houses/parts'
import { carriageOutline, KERB_HEIGHT } from './streetGeometry'

const RAD = Math.PI / 180
/** the lowest the sun is taken to stand for a shadow's length (degrees, rule E3) */
export const SHADOW_LOWEST = 3
/** a shadow lies this far over its surface (rule E6) */
export const SHADOW_LIFT = 0.01
/** the opacity at its full, once the sun is FULL_AT up (rule E5, matched to our house's real shadow on the lawn) */
export const SHADOW_DARKNESS = 0.2
const FULL_AT = 30

/** The shadows at the lot's level and on the carriageways, in plan ([x, z]). */
export interface FlatShadows {
  lot: MultiPolygon
  carriage: MultiPolygon
}

/** Every corner of a part: a box's eight, a polygon's points, a slab's points and the same lifted by its thickness. */
function corners(part: Part): Point[] {
  if (part.type === 'box') {
    const [a, b] = [part.min, part.max]
    const out: Point[] = []
    for (const x of [a[0], b[0]]) for (const y of [a[1], b[1]]) for (const z of [a[2], b[2]]) out.push([x, y, z])
    return out
  }
  if (part.type === 'poly') return [...part.points]
  return [...part.points, ...part.points.map(([x, y, z]): Point => [x, y + part.thickness, z])]
}

/** The convex hull of plan points, counter-clockwise in (x, z), no point repeated (Andrew's monotone chain). */
export function hull(points: readonly [number, number][]): [number, number][] {
  const sorted = [...points].sort((p, q) => p[0] - q[0] || p[1] - q[1])
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const chain = (list: [number, number][]) => {
    const out: [number, number][] = []
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 1e-12) out.pop()
      out.push(p)
    }
    out.pop()
    return out
  }
  return [...chain(sorted), ...chain(sorted.reverse())]
}

/** The sun's direction, held to SHADOW_LOWEST degrees up at the lowest (its bearing kept). */
export function heldSun(toSun: readonly [number, number, number]): [number, number, number] {
  const floor = Math.sin(SHADOW_LOWEST * RAD)
  if (toSun[1] >= floor) return [toSun[0], toSun[1], toSun[2]]
  const level = Math.hypot(toSun[0], toSun[2]) || 1
  const across = Math.cos(SHADOW_LOWEST * RAD)
  return [(toSun[0] / level) * across, floor, (toSun[2] / level) * across]
}

/**
 * Every plan point is snapped to a grid before it is clipped: a sun lined up with the houses' walls casts edges a
 * rounding error off collinear with them, and polygon-clipping can fail on those (the review found one sun in eight
 * along the axes throwing); on a grid they are collinear exactly. A few unions still fail on the finest grid (2 of
 * 67,200 real suns); the same shapes on a coarser grid do not, so each failure tries the next: 0.01 mm, 0.1 mm, 1 mm,
 * 1 cm, all finer than a shadow's edge can show.
 */
const GRIDS = [1e5, 1e4, 1e3, 1e2]

const box = (minX: number, minZ: number, maxX: number, maxZ: number): Polygon => [
  [
    [minX, minZ],
    [maxX, minZ],
    [maxX, maxZ],
    [minX, maxZ],
    [minX, minZ],
  ],
]

/**
 * The neighbours' shadows (rules E2..E4): each massing part's corners cast along the sun onto the ground, their hull, all
 * joined and cut to the extent; at the lot's level less the carriageways and our lot, on the carriageways the same moved
 * KERB_HEIGHT / tan(elevation) away from the sun.
 */
export function flatShadows(street: Street, lot: Lot, toSun: readonly [number, number, number]): FlatShadows {
  for (const grid of GRIDS) {
    try {
      return castShadows(street, lot, toSun, grid)
    } catch {
      // on to the next, coarser grid
    }
  }
  // the last resort, never reached in the tests' sweeps: no shadows for this sun rather than a scene that stops drawing
  return { lot: [], carriage: [] }
}

function castShadows(street: Street, lot: Lot, toSun: readonly [number, number, number], grid: number): FlatShadows {
  const snap = (v: number) => Math.round(v * grid) / grid || 0
  const snapped = ([x, z]: readonly [number, number]): [number, number] => [snap(x), snap(z)]
  const [dx, dy, dz] = heldSun(toSun)
  const shapes: Polygon[] = []
  for (const l of street.lots) {
    if (!l.house) continue
    const angle = (l.facing * Math.PI) / 180
    // exact quarter turns, as houseGeometry places a house
    const [cos, sin] = [Math.round(Math.cos(angle)), Math.round(Math.sin(angle))]
    for (const part of l.house.parts) {
      if (part.kind !== 'massing') continue
      const cast = corners(part).map(([u, y, v]): [number, number] => {
        const x = l.roomX + u * cos + v * sin
        const z = l.roomZ - u * sin + v * cos
        const k = y / dy
        return snapped([x - dx * k, z - dz * k])
      })
      const ring = hull(cast)
      if (ring.length >= 3) shapes.push([[...ring, ring[0]]])
    }
  }
  if (shapes.length === 0) return { lot: [], carriage: [] }
  const { extent } = street
  const all = polygonClipping.intersection(polygonClipping.union(shapes[0], ...shapes.slice(1)), box(snap(extent.minX), snap(extent.minZ), snap(extent.maxX), snap(extent.maxZ)))
  const carriages = carriageOutline(street).map((ring): Polygon => [ring.map(snapped)])
  const road = carriages.length > 0 ? polygonClipping.union(carriages[0], ...carriages.slice(1)) : []
  const ours = box(snap(-lot.w / 2), snap(-lot.d / 2), snap(lot.w / 2), snap(lot.d / 2))
  const atLot = polygonClipping.difference(all, ours, road)
  const [sx, sz] = [(-dx * KERB_HEIGHT) / dy, (-dz * KERB_HEIGHT) / dy]
  const lowered: MultiPolygon = all.map((polygon) => polygon.map((ring) => ring.map(([x, z]): [number, number] => snapped([x + sx, z + sz]))))
  const atRoad = road.length > 0 ? polygonClipping.intersection(lowered, road) : []
  return { lot: atLot, carriage: atRoad }
}

/** The shapes as one mesh, each 1 cm over its surface (rule E6), its triangles facing up; null when there are none. */
export function flatShadowGeometry(shadows: FlatShadows): BufferGeometry | null {
  const positions: number[] = []
  const lay = (shape: MultiPolygon, y: number) => {
    for (const polygon of shape) {
      // as the mesh will hold them (float32), so a sliver's winding is judged on the points it is drawn with
      const [outer, ...holes] = polygon.map((ring) => ring.slice(0, -1).map(([x, z]) => new Vector2(Math.fround(x), Math.fround(z))))
      if (!outer || outer.length < 3) continue
      const points = [outer, ...holes].flat()
      for (const [a, b, c] of ShapeUtils.triangulateShape(outer, holes)) {
        const [p, q, r] = [points[a], points[b], points[c]]
        // up (+y) when (q - p) x (r - p) has a negative y: in (x, z) that is a clockwise turn; no area, no triangle
        const turn = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
        if (Math.abs(turn) < 1e-9) continue
        for (const v of turn < 0 ? [p, q, r] : [p, r, q]) positions.push(v.x, y, v.y)
      }
    }
  }
  lay(shadows.lot, SHADOW_LIFT)
  lay(shadows.carriage, -KERB_HEIGHT + SHADOW_LIFT)
  if (positions.length === 0) return null
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

/** v51: the moon's shadows, matched by eye to our house's real one on the lawn at night */
export const MOON_DARKNESS = 0.28

/** How dark the shadows are drawn at a sun elevation (degrees, rule E5): none at night, full from FULL_AT up. */
export const shadowOpacity = (elevation: number): number => SHADOW_DARKNESS * Math.min(1, Math.max(0, elevation) / FULL_AT) * sunFade(elevation)
