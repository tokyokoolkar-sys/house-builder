// v49 (round 2 Q5, round 3 Q3): a pitched roof edge standing along a taller wall stops at that wall's face. A gable, a
// shed and a butterfly stop their eave there (asBuilt); a hip's and a mansard's faces, and every style's end pieces,
// are cut back to it here: whatever lies past the face, in a band reaching out to where the edge's eave would be, goes.
// The band runs the edge's length, and past a corner where the eave beside it turns away, so that eave stops at the
// same face. Pure.
import polygonClipping, { type Pair, type Polygon } from 'polygon-clipping'
import { WALL_THICKNESS } from '../../core/constants'
import type { Vec2 } from '../../core/types'
import type { EdgeFace } from './edgeSupports'
import type { EndPiece, SlopeFace } from './pitched'

const HALF_WALL = WALL_THICKNESS / 2
/** a little more than nothing, so that what lies on the band's far sides is taken too */
const MORE = 1e-3

/** A band past a stopped edge's taller wall: a convex ring on the plan. */
export type StopBand = readonly Vec2[]

/**
 * The bands past each stopped edge of a roof drawn on `nodes` (EdgeFace.stop): from the taller wall's face out to the
 * edge's eave with `overhangs` or a plain wall's outer face, whichever is further; along the edge, past each end where
 * the corner is convex by the larger of the eave beside it and half a wall.
 */
export function stopBands(nodes: readonly Vec2[], overhangs: readonly number[], faces?: readonly EdgeFace[]): StopBand[] {
  if (!faces?.some((face) => face.stop !== undefined)) return []
  const count = nodes.length
  let twice = 0
  nodes.forEach((a, i) => (twice += a.x * nodes[(i + 1) % count].z - nodes[(i + 1) % count].x * a.z))
  const way = twice > 0 ? 1 : -1
  // As reachFromOutline: an eave lies its overhang out from a plain wall's outer face.
  const reach = (i: number) => Math.max((overhangs[i] ?? 0) + HALF_WALL, HALF_WALL)
  const bands: StopBand[] = []
  nodes.forEach((a, i) => {
    const stop = faces[i]?.stop
    if (stop === undefined) return
    const b = nodes[(i + 1) % count]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (length === 0) return
    const along = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
    const out = { x: way * along.z, z: -way * along.x }
    // A corner is convex when the next edge turns inward: the eave beside it runs on past the wall's end.
    const turn = (p: Vec2, q: Vec2, r: Vec2) => way * ((q.x - p.x) * (r.z - q.z) - (q.z - p.z) * (r.x - q.x)) > 0
    const before = nodes[(i + count - 1) % count]
    const after = nodes[(i + 2) % count]
    const start = turn(before, a, b) ? -(reach((i + count - 1) % count) + MORE) : 0
    const end = length + (turn(a, b, after) ? reach((i + 1) % count) + MORE : 0)
    const near = stop
    const far = Math.max(stop, reach(i)) + MORE
    const at = (s: number, o: number): Vec2 => ({ x: a.x + along.x * s + out.x * o, z: a.z + along.z * s + out.z * o })
    bands.push([at(start, near), at(end, near), at(end, far), at(start, far)])
  })
  return bands
}

const asRing = (points: readonly Vec2[]): Pair[] => [...points, points[0]].map((p): Pair => [p.x, p.z])
const fromRing = (ring: readonly Pair[]): Vec2[] => ring.slice(0, -1).map(([x, z]) => ({ x, z }))

function signedArea(ring: readonly Vec2[]): number {
  let twice = 0
  ring.forEach((p, k) => (twice += p.x * ring[(k + 1) % ring.length].z - ring[(k + 1) % ring.length].x * p.z))
  return twice / 2
}

/** how close (m) two corners of the cut faces are taken for one: so faces that met along a line still meet exactly */
const SAME = 1e-9

/**
 * The faces with the bands taken out, each on its own plane. A face the bands miss is the very face; one cut keeps its
 * winding; one cut in two is two faces; one wholly in a band is gone. Every corner is one of the faces' own or one the
 * cut faces share bit for bit, so a point on the line two faces meet along is on one of them (roofSurfaceAt). When any
 * face splits or goes, every face carries the plane it came from (`plane`), so a hip's slopes are still told apart.
 */
export function clipFaces(faces: readonly SlopeFace[], bands: readonly StopBand[]): SlopeFace[] {
  if (bands.length === 0) return [...faces]
  const cut: Polygon[] = bands.map((band) => [asRing(band)])
  const pieces = faces.map((face): Vec2[][] | null => {
    const area = signedArea(face.polygon)
    const left = polygonClipping.difference([asRing(face.polygon)], ...cut.map((polygon) => [polygon])).map((polygon) => fromRing(polygon[0]))
    if (Math.abs(left.reduce((sum, ring) => sum + Math.abs(signedArea(ring)), 0) - Math.abs(area)) < 1e-10) return null
    return left.map((ring) => (Math.sign(signedArea(ring)) === Math.sign(area) ? ring : [...ring].reverse()))
  })
  if (pieces.every((left) => left === null)) return [...faces]
  const pool: Vec2[] = faces.flatMap((face) => face.polygon)
  const snap = (p: Vec2): Vec2 => {
    const found = pool.find((q) => Math.abs(q.x - p.x) <= SAME && Math.abs(q.z - p.z) <= SAME)
    if (found) return found
    pool.push(p)
    return p
  }
  for (const left of pieces) left?.forEach((ring, k) => (left[k] = ring.map(snap)))
  const changed = pieces.some((left) => left !== null && left.length !== 1)
  return faces.flatMap((face, i) => {
    const plane = changed && face.plane === undefined ? { plane: i } : {}
    const left = pieces[i]
    return left === null ? [{ ...face, ...plane }] : left.map((polygon) => ({ ...face, polygon, ...plane }))
  })
}

/** The stretches of an end piece's line (as `from`, `to` along it) inside the bands: what of it stands past a face. */
export function bandCover(piece: Pick<EndPiece, 'origin' | 'along'>, bands: readonly StopBand[]): [number, number][] {
  const cover: [number, number][] = []
  for (const band of bands) {
    // The line origin + along t against each side of the convex ring (Cyrus-Beck).
    let [low, high] = [-Infinity, Infinity]
    let twice = 0
    band.forEach((p, k) => (twice += p.x * band[(k + 1) % band.length].z - band[(k + 1) % band.length].x * p.z))
    const sign = twice > 0 ? 1 : -1
    for (let k = 0; k < band.length && low <= high; k++) {
      const p = band[k]
      const q = band[(k + 1) % band.length]
      // Inward normal of the side p -> q.
      const n = { x: -sign * (q.z - p.z), z: sign * (q.x - p.x) }
      const offset = (piece.origin.x - p.x) * n.x + (piece.origin.z - p.z) * n.z
      const rate = piece.along.x * n.x + piece.along.z * n.z
      if (Math.abs(rate) < 1e-12) {
        if (offset < 0) high = -Infinity
        continue
      }
      const t = -offset / rate
      if (rate > 0) low = Math.max(low, t)
      else high = Math.min(high, t)
    }
    if (high > low) cover.push([low, high])
  }
  return cover
}
