// v49 (round 2 Q5, round 3 Q3): a pitched roof edge standing along a taller wall stops at that wall's face. A gable
// stops its eave there (asBuilt); every other style's faces, and every style's end pieces, are cut back to it here,
// plumb: nothing inside the taller walls, wherever they run, nothing between the face and the edge along it, and
// nothing past the face outside the drawn outline beside it, so the eaves running past the wall's corner stop at the
// same face. The roof over the low room beside the wall's end stays. Pure.
import polygonClipping, { type Pair, type Polygon } from 'polygon-clipping'
import { WALL_THICKNESS } from '../../core/constants'
import type { Vec2 } from '../../core/types'
import type { EdgeFace } from './edgeSupports'
import { effectiveOuters } from './outline'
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
 * The bands past each stopped edge of a roof drawn on `nodes` with `overhangs` (EdgeFace.stop), convex rings on the
 * plan. Three kinds, so that none runs on past the walls into the roof over the low room:
 * - the taller walls themselves (EdgeFace.walls), as far as each runs and its joins reach;
 * - between the face and the drawn edge, the edge's own length;
 * - past it, what lies past the face outside the drawn outline: on a convex outline all of it, out to beyond the
 *   roof; on another the edge's own eave, out to its mitres with the eaves beside it, and past each convex corner
 *   what of the eave beside it lies past the face, so it stops at the same face.
 */
export function stopBands(nodes: readonly Vec2[], overhangs: readonly number[], faces?: readonly EdgeFace[]): StopBand[] {
  if (!faces?.some((face) => face.stop !== undefined)) return []
  const count = nodes.length
  let twice = 0
  nodes.forEach((a, i) => (twice += a.x * nodes[(i + 1) % count].z - nodes[(i + 1) % count].x * a.z))
  const way = twice > 0 ? 1 : -1
  // As reachFromOutline: an eave lies its overhang out from the face its edge is built on, the outer face of the wall
  // under it (effectiveOuters) or, where the builder falls back to the drawn outline, half a plain wall: the further of
  // the two, and a little more, to take it all.
  const outers = effectiveOuters(nodes, faces) ?? []
  const far = (i: number) => {
    const outer = Math.max(outers[i] ?? HALF_WALL, HALF_WALL)
    return Math.max((overhangs[i] ?? 0) + outer, outer) + MORE
  }
  const edges = nodes.map((a, i) => {
    const b = nodes[(i + 1) % count]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    const along = length === 0 ? { x: 0, z: 0 } : { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
    return { a, length, along, out: { x: way * along.z, z: -way * along.x } }
  })
  const dot = (p: Vec2, q: Vec2) => p.x * q.x + p.z * q.z
  // Each node's turn: positive where the outline turns toward its inside (a convex corner), negative where it turns out.
  const turn = (k: number) => {
    const [p, q] = [edges[(k + count - 1) % count].along, edges[k].along]
    return way * (p.x * q.z - p.z * q.x)
  }
  const convex = nodes.every((_, k) => turn(k) >= -1e-9)
  const xs = nodes.map((p) => p.x)
  const zs = nodes.map((p) => p.z)
  // Further than anything of the roof reaches.
  const beyond = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) + 2 * Math.max(...nodes.map((_, k) => far(k))) + 1
  const [x0, x1, z0, z1] = [Math.min(...xs) - beyond, Math.max(...xs) + beyond, Math.min(...zs) - beyond, Math.max(...zs) + beyond]
  const all: Vec2[] = [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }]
  type Side = readonly [Vec2, number]
  /** The plan where p·n >= c for every side given. */
  const within = (sides: readonly Side[]) => sides.reduce<Vec2[]>((ring, [n, c]) => (ring.length >= 3 ? keepSide(ring, n, c) : ring), all)
  /** At least `o` out of edge k's drawn line, and at most. */
  const outOf = (k: number, o: number): Side => [edges[k].out, dot(edges[k].out, edges[k].a) + o]
  const inOf = (k: number, o: number): Side => [{ x: -edges[k].out.x, z: -edges[k].out.z }, -(dot(edges[k].out, edges[k].a) + o)]
  // At node k, the line from it through its two eaves' mitre (each `far` out): edge k's side of it.
  const mitres = nodes.map((p, k): Side => {
    const before = (k + count - 1) % count
    const [n0, n1] = [edges[before].out, edges[k].out]
    const [c0, c1] = [dot(n0, edges[before].a) + far(before), dot(n1, p) + far(k)]
    const det = n0.x * n1.z - n0.z * n1.x
    const m = Math.abs(det) < 1e-9 ? { x: p.x + n1.x, z: p.z + n1.z } : { x: (c0 * n1.z - c1 * n0.z) / det, z: (n0.x * c1 - n1.x * c0) / det }
    const across = { x: -(m.z - p.z), z: m.x - p.x }
    const toward = dot(across, edges[k].along) >= 0 ? across : { x: -across.x, z: -across.z }
    return [toward, dot(toward, p)]
  })
  const against = ([n, c]: Side): Side => [{ x: -n.x, z: -n.z }, -c]
  /** Edge k's eave from `from` out of its drawn line, between its mitres. */
  const eave = (k: number, from: number, more: readonly Side[] = []) =>
    within([outOf(k, from), inOf(k, far(k)), mitres[k], against(mitres[(k + 1) % count]), ...more])
  const bands: StopBand[] = []
  const add = (ring: readonly Vec2[]) => {
    if (ring.length >= 3) bands.push(ring)
  }
  nodes.forEach((_, i) => {
    const stop = faces[i]?.stop
    const { a, length, along, out } = edges[i]
    if (stop === undefined || length === 0) return
    for (const ring of faces[i].walls ?? []) add(ring)
    const at = (s: number, o: number): Vec2 => ({ x: a.x + along.x * s + out.x * o, z: a.z + along.z * s + out.z * o })
    if (stop < 0) add([at(0, stop), at(length, stop), at(length, 0), at(0, 0)])
    if (convex) {
      // Outside a convex outline is outside one of its edges' lines.
      add(within([outOf(i, Math.max(stop, 0))]))
      nodes.forEach((__, k) => k !== i && add(within([outOf(i, stop), outOf(k, 0)])))
      return
    }
    add(eave(i, Math.max(stop, 0)))
    const [previous, next] = [(i + count - 1) % count, (i + 1) % count]
    if (turn(i) > 1e-9) add(eave(previous, 0, [outOf(i, stop)]))
    if (turn(next) > 1e-9) add(eave(next, 0, [outOf(i, stop)]))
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

/** How far a side lies from p (m), along its whole length. */
function distanceTo(p: Vec2, [a, b]: readonly [Vec2, Vec2]): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z]
  const length = dx * dx + dz * dz
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / length))
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t)
}

/**
 * A new corner of the cut, off the grid: where the face's side and the band's side it stands on cross, so a slanted cut
 * stays on its line (rounded, it leans by up to half a cell, more where the two sides cross at a slant). As it came
 * when it is on no one side of each, or they are all but parallel.
 */
function exactly(p: Vec2, faceSides: readonly (readonly [Vec2, Vec2])[], bandSides: readonly (readonly [Vec2, Vec2])[]): Vec2 {
  const nearest = (all: readonly (readonly [Vec2, Vec2])[]) => {
    let [best, gap] = [undefined as (readonly [Vec2, Vec2]) | undefined, 1.5 / GRID]
    for (const side of all) {
      const d = distanceTo(p, side)
      if (d <= gap) [best, gap] = [side, d]
    }
    return best
  }
  const [f, g] = [nearest(faceSides), nearest(bandSides)]
  if (!f || !g) return p
  const [r, s] = [{ x: f[1].x - f[0].x, z: f[1].z - f[0].z }, { x: g[1].x - g[0].x, z: g[1].z - g[0].z }]
  const det = r.x * s.z - r.z * s.x
  // The sine of the angle they cross at: the clipper's corner, on sides each off by up to half a cell, is off along
  // them by up to that over it. Sides closer than about 6 degrees keep it (a corner never moves more than 2 mm).
  const sine = Math.abs(det) / (Math.hypot(r.x, r.z) * Math.hypot(s.x, s.z))
  if (!(sine >= 0.1)) return p
  const t = ((g[0].x - f[0].x) * s.z - (g[0].z - f[0].z) * s.x) / det
  // A side square to an axis keeps its coordinate bit for bit (a wall's face at x = -0.075 stays at -0.075).
  const q = {
    x: s.x === 0 ? g[0].x : r.x === 0 ? f[0].x : f[0].x + r.x * t,
    z: s.z === 0 ? g[0].z : r.z === 0 ? f[0].z : f[0].z + r.z * t,
  }
  return Math.hypot(q.x - p.x, q.z - p.z) <= 2 / GRID / sine ? q : p
}
/** how close (m) two new corners of the cut faces are taken for one: so faces that met along a line still meet exactly */
const SAME = 1e-9
/** m: a side this short, or a spike this thin, is the clipper's rounding, not the roof */
const HAIR = 1e-6

/**
 * A cut piece without what the grid left on it: a corner on top of the last, a spike out and straight back, and a crumb
 * smaller than one of the grid's cells (none at all). The clipper's corners come back off its grid, so two of them may
 * land a hair apart, or a sliver below a cell fold flat.
 */
function cleaned(points: readonly Vec2[]): Vec2[] {
  const ring = [...points]
  for (let k = 0; ring.length >= 3 && k < ring.length; ) {
    const [a, b, c] = [ring[(k + ring.length - 1) % ring.length], ring[k], ring[(k + 1) % ring.length]]
    const [ab, bc] = [Math.hypot(b.x - a.x, b.z - a.z), Math.hypot(c.x - b.x, c.z - b.z)]
    const cross = (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x)
    const back = (a.x - b.x) * (c.x - b.x) + (a.z - b.z) * (c.z - b.z) > 0
    if (ab <= HAIR || (back && Math.abs(cross) <= HAIR * Math.max(ab, bc))) {
      ring.splice(k, 1)
      k = Math.max(k - 1, 0)
    } else k++
  }
  return ring.length >= 3 && Math.abs(signedArea(ring)) > 1 / GRID / GRID ? ring : []
}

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
  // The grid's origin a whole 100 m below everything cut: the clipper compares coordinates relative to their size, and
  // loses its way on crossings a hair off zero (a roof at the plan's origin, turned).
  const all = [...faces.map((face) => face.polygon), ...bands].flat()
  const [ox, oz] = [Math.floor(Math.min(...all.map((p) => p.x))) - 100, Math.floor(Math.min(...all.map((p) => p.z))) - 100]
  const onGrid = (p: Vec2): Pair => [Math.round((p.x - ox) * GRID), Math.round((p.z - oz) * GRID)]
  for (const ring of [...faces.map((face) => face.polygon), ...bands])
    for (const p of ring) {
      const [x, z] = onGrid(p)
      if (!given.has(`${x},${z}`)) given.set(`${x},${z}`, p)
    }
  const ring = (points: readonly Vec2[]): Pair[] => [...points, points[0]].map(onGrid)
  const sides = (rings: readonly (readonly Vec2[])[]) => rings.flatMap((r) => r.map((p, k): [Vec2, Vec2] => [p, r[(k + 1) % r.length]]))
  const [faceSides, bandSides] = [sides(faces.map((face) => face.polygon)), sides(bands)]
  const made: Vec2[] = []
  const back = ([x, z]: Pair): Vec2 => {
    const own = given.get(`${x},${z}`)
    if (own) return own
    const p = exactly({ x: ox + x / GRID, z: oz + z / GRID }, faceSides, bandSides)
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
      const left = polygonClipping
        .difference([ring(face.polygon)], ...cut.map((polygon) => [polygon]))
        .map((polygon) => cleaned(polygon[0].slice(0, -1).map(back)))
        .filter((piece) => piece.length)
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
