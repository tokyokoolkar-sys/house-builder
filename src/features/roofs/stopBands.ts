// v49 (round 2 Q5, round 3 Q3): a pitched roof edge standing along a taller wall stops at that wall's face. A gable
// stops its eave there (asBuilt); every other style's faces, and every style's end pieces, are cut back to it here:
// whatever lies past the face goes, plumb. Along the edge, everything past the face out to beyond the roof (a convex
// outline) or to the edge's eave (any other, whose other wings past the face stay); past each convex corner, what of
// the eave beside it lies past the face, so it stops at the same face. Pure.
import polygonClipping, { type Pair, type Polygon } from 'polygon-clipping'
import { WALL_THICKNESS } from '../../core/constants'
import type { Vec2 } from '../../core/types'
import type { EdgeFace } from './edgeSupports'
import type { EndPiece, SlopeFace } from './pitched'

const HALF_WALL = WALL_THICKNESS / 2
/** a little more than nothing, so that what lies on a band's far sides is taken too */
const MORE = 1e-3

/** A band past a stopped edge's taller wall: a convex ring on the plan. */
export type StopBand = readonly Vec2[]

/** The part of a convex ring where p·n >= c: convex again, maybe empty. */
function keepSide(ring: readonly Vec2[], n: Vec2, c: number): Vec2[] {
  const out: Vec2[] = []
  ring.forEach((p, k) => {
    const q = ring[(k + 1) % ring.length]
    const [dp, dq] = [p.x * n.x + p.z * n.z - c, q.x * n.x + q.z * n.z - c]
    if (dp >= 0) out.push(p)
    if ((dp >= 0) !== (dq >= 0)) {
      const t = dp / (dp - dq)
      out.push({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t })
    }
  })
  return out
}

/**
 * The bands past each stopped edge of a roof drawn on `nodes` with `overhangs` (EdgeFace.stop), each from the taller
 * wall's face out. Along the edge: on a convex outline out to beyond the roof, on another out to the edge's eave or a
 * plain wall's outer face, whichever is further; at a corner turning out onto another stopped edge, on to that edge's
 * face (the corner of the two walls). Past each convex corner, the eave beside it: what lies past the face outside that
 * edge's drawn line, on a convex outline as far as the roof goes, on another as far as that eave reaches (its mitre
 * with this edge's eave, or where its eave line crosses the face).
 */
export function stopBands(nodes: readonly Vec2[], overhangs: readonly number[], faces?: readonly EdgeFace[]): StopBand[] {
  if (!faces?.some((face) => face.stop !== undefined)) return []
  const count = nodes.length
  let twice = 0
  nodes.forEach((a, i) => (twice += a.x * nodes[(i + 1) % count].z - nodes[(i + 1) % count].x * a.z))
  const way = twice > 0 ? 1 : -1
  // As reachFromOutline: an eave lies its overhang out from a plain wall's outer face.
  const reach = (i: number) => Math.max((overhangs[i] ?? 0) + HALF_WALL, HALF_WALL)
  // Each node's turn: positive where the outline turns toward its inside (a convex corner), negative where it turns out.
  const turn = (k: number) => {
    const [p, q, r] = [nodes[(k + count - 1) % count], nodes[k], nodes[(k + 1) % count]]
    return way * ((q.x - p.x) * (r.z - q.z) - (q.z - p.z) * (r.x - q.x))
  }
  const convex = nodes.every((_, k) => turn(k) >= -1e-9)
  const xs = nodes.map((p) => p.x)
  const zs = nodes.map((p) => p.z)
  // Further than anything of the roof reaches.
  const beyond = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) + 2 * Math.max(...nodes.map((_, k) => reach(k))) + 1
  const unit = (p: Vec2, q: Vec2) => {
    const length = Math.hypot(q.x - p.x, q.z - p.z)
    return { x: (q.x - p.x) / length, z: (q.z - p.z) / length }
  }
  /** The outward normal of the edge from p to q. */
  const outward = (p: Vec2, q: Vec2) => {
    const d = unit(p, q)
    return { x: way * d.z, z: -way * d.x }
  }
  const bands: StopBand[] = []
  nodes.forEach((a, i) => {
    const stop = faces[i]?.stop
    if (stop === undefined) return
    const b = nodes[(i + 1) % count]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (length === 0) return
    const [previous, next] = [(i + count - 1) % count, (i + 1) % count]
    const along = unit(a, b)
    const out = outward(a, b)
    const at = (s: number, o: number): Vec2 => ({ x: a.x + along.x * s + out.x * o, z: a.z + along.z * s + out.z * o })
    const far = (convex ? beyond : Math.max(stop, reach(i))) + MORE
    // Past each end by half a wall, as far as a wall joined there reaches; at a corner turning out onto another stopped
    // edge, on to that edge's face too: the two walls' corner.
    const onto = (k: number, neighbour: number) => Math.max(HALF_WALL, turn(k) < -1e-9 ? -(faces[neighbour]?.stop ?? 0) : 0)
    const [from, to] = [-onto(i, previous), length + onto(next, next)]
    bands.push([at(from, stop), at(to, stop), at(to, far), at(from, far)])
    // How far along this edge the eave of the edge from p to q (reach r) reaches between the face and the band's far
    // side: where its eave line crosses those two lines.
    const crossings = (p: Vec2, q: Vec2, r: number): number[] => {
      const n = outward(p, q)
      const rate = along.x * n.x + along.z * n.z
      if (Math.abs(rate) < 1e-9) return []
      return [stop, far].map((o) => (r - ((a.x - p.x) * n.x + (a.z - p.z) * n.z) - o * (out.x * n.x + out.z * n.z)) / rate)
    }
    const wing = (p: Vec2, q: Vec2, s0: number, s1: number) => {
      // Past the face, outside the neighbour's drawn line: its eave, never the roof over the room beside it.
      const n = outward(p, q)
      const ring = keepSide([at(s0, stop), at(s1, stop), at(s1, far), at(s0, far)], n, p.x * n.x + p.z * n.z)
      if (ring.length >= 3) bands.push(ring)
    }
    if (turn(i) > 1e-9) wing(nodes[previous], a, convex ? -beyond : Math.min(-reach(previous), ...crossings(nodes[previous], a, reach(previous))) - MORE, 0)
    if (turn(next) > 1e-9) wing(b, nodes[(i + 2) % count], length, convex ? length + beyond : Math.max(length + reach(next), ...crossings(b, nodes[(i + 2) % count], reach(next))) + MORE)
  })
  return bands
}

function signedArea(ring: readonly Vec2[]): number {
  let twice = 0
  ring.forEach((p, k) => (twice += p.x * ring[(k + 1) % ring.length].z - ring[(k + 1) % ring.length].x * p.z))
  return twice / 2
}

/** the clipper's grid, per metre: a tenth of a millimetre (as floors/besideWalls) */
const GRID = 10000
/** how close (m) two new corners of the cut faces are taken for one: so faces that met along a line still meet exactly */
const SAME = 1e-9

let warned = false

/**
 * The faces with the bands taken out, each on its own plane. A face the bands miss is the very face; one cut keeps its
 * winding; one cut in two is two faces; one wholly in a band is gone. Cut on the clipper's grid, every corner of the
 * faces put back where it was and the new ones shared bit for bit between faces; where the clipper gives up (corners a
 * hair apart), the faces stay as they were. When any face splits or goes, every face carries the plane it came from
 * (`plane`), so slopes are still told apart by where they came from (a butterfly's A and B, a dormer's face); unless
 * `tag` is false (a mansard drawn as its hip, whose faces carry no plane: pitchHandles reads that).
 */
export function clipFaces(faces: readonly SlopeFace[], bands: readonly StopBand[], tag = true): SlopeFace[] {
  if (bands.length === 0) return [...faces]
  const given = new Map<string, Vec2>()
  const onGrid = (p: Vec2): Pair => [Math.round(p.x * GRID), Math.round(p.z * GRID)]
  for (const face of faces)
    for (const p of face.polygon) {
      const [x, z] = onGrid(p)
      if (!given.has(`${x},${z}`)) given.set(`${x},${z}`, p)
    }
  const ring = (points: readonly Vec2[]): Pair[] => [...points, points[0]].map(onGrid)
  const made: Vec2[] = []
  const back = ([x, z]: Pair): Vec2 => {
    const own = given.get(`${x},${z}`)
    if (own) return own
    const p = { x: x / GRID, z: z / GRID }
    const found = made.find((q) => Math.abs(q.x - p.x) <= SAME && Math.abs(q.z - p.z) <= SAME)
    if (found) return found
    made.push(p)
    return p
  }
  const cut: Polygon[] = bands.map((band) => [ring(band)])
  let pieces: (Vec2[][] | null)[]
  try {
    pieces = faces.map((face): Vec2[][] | null => {
      const area = signedArea(face.polygon)
      const left = polygonClipping.difference([ring(face.polygon)], ...cut.map((polygon) => [polygon])).map((polygon) => polygon[0].slice(0, -1).map(back))
      if (Math.abs(left.reduce((sum, piece) => sum + Math.abs(signedArea(piece)), 0) - Math.abs(area)) < 1e-8) return null
      return left.map((piece) => (Math.sign(signedArea(piece)) === Math.sign(area) ? piece : [...piece].reverse()))
    })
  } catch (error) {
    if (!warned) console.warn('A roof could not be cut back to a taller wall; it is drawn uncut.', error)
    warned = true
    return [...faces]
  }
  if (pieces.every((left) => left === null)) return [...faces]
  const changed = pieces.some((left) => left !== null && left.length !== 1)
  return faces.flatMap((face, i) => {
    const plane = tag && changed && face.plane === undefined ? { plane: i } : {}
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
