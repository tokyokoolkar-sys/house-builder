// v49 (round 2 Q5, round 3 Q3): a pitched roof edge standing along a taller wall stops at that wall's face; v51 (SPEC v51
// rule 14): where the walls run along part of it, only as far as they run. A gable stops a whole eave there (asBuilt);
// every other style's faces, a gable's stopped in part, and every style's end pieces, are cut back to it here, plumb: nothing inside the taller walls, wherever they run, nothing between the face and the edge along it, and
// nothing past the face outside the drawn outline beside it, so the eaves running past the wall's corner stop at the
// same face. The roof over the low room beside the wall's end stays. Pure.
import polygonClipping from 'polygon-clipping'
import { WALL_THICKNESS } from '../../core/constants'
import { signedArea } from '../../core/geometry'
import { cleaned, clipped, parted } from '../../core/safeClip'
import type { Vec2 } from '../../core/types'
import { warnOnce } from '../../core/warnOnce'
import { ON_LINE, type EdgeFace, type StopRun } from './edgeSupports'
import { effectiveOuters } from './outline'
import type { EndPiece, SlopeFace } from './pitched'

const HALF_WALL = WALL_THICKNESS / 2
/** a little more than nothing, so that what lies on a band's far sides is taken too */
const MORE = 1e-3
/** the sine of the turn (a degree) an outline takes at a corner: less is a point on a side that runs straight on */
const CORNER = 0.0175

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

/** v51: the faces with the stops along whole edges left out: what is cut out of a gable's slopes, whose whole eave asBuilt moves. */
export const partsOnly = (faces?: readonly EdgeFace[]): readonly EdgeFace[] | undefined =>
  faces?.some((face) => face.parts) ? faces.map(({ outer, inner, parts }) => ({ outer, inner, ...(parts ? { parts } : {}) })) : undefined

/** An edge's stops: as far as each face it stops at runs (EdgeFace.parts), along the whole of it, or none. */
const runsOf = ({ stop, walls = [], parts }: EdgeFace, length: number): readonly StopRun[] => parts ?? (stop === undefined ? [] : [{ from: 0, to: length, stop, walls, meets: [] }])

/**
 * The bands past each stopped edge of a roof drawn on `nodes` with `overhangs` (EdgeFace.stop, EdgeFace.parts), convex
 * rings on the plan. Three kinds, so that none runs on past the walls into the roof over the low room, each only as far
 * as the walls run where they leave a part of the edge bare:
 * - the taller walls themselves (EdgeFace.walls), as far as each runs and its joins reach, and past the face those that
 *   meet them where they end;
 * - between the face and the drawn edge, the edge's own length;
 * - past it, what lies past the face outside the drawn outline: on a convex outline all of it, out to beyond the
 *   roof; on another the edge's own eave, out to its mitres with the eaves beside it, and past each convex corner
 *   what of the eave beside it lies past the face, so it stops at the same face.
 */
export function stopBands(nodes: readonly Vec2[], overhangs: readonly number[], faces?: readonly EdgeFace[]): StopBand[] {
  if (!faces?.some((face) => face.stop !== undefined || face.parts)) return []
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
  const corner = (k: number) => turn(k) > CORNER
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
  const stopEdge = (i: number, { from, to, stop, walls, meets }: StopRun) => {
    const { a, length, along, out } = edges[i]
    for (const ring of walls) add(ring)
    for (const ring of meets) add(keepSide(ring, ...outOf(i, stop)))
    // v51: past an end of the walls short of the edge's own the eave stays; at the edge's own end the eave beside stops too.
    const [starts, ends] = [from <= ON_LINE, to >= length - ON_LINE]
    const start = dot(along, a)
    const next = (i + 1) % count
    const run: Side[] = [...(starts ? [] : [[along, start + from] as const]), ...(ends ? [] : [[{ x: -along.x, z: -along.z }, -(start + to)] as const])]
    const at = (s: number, o: number): Vec2 => ({ x: a.x + along.x * s + out.x * o, z: a.z + along.z * s + out.z * o })
    const [s0, s1] = [starts ? 0 : from, ends ? length : to]
    if (stop < 0) add([at(s0, stop), at(s1, stop), at(s1, 0), at(s0, 0)])
    if (convex) {
      // Outside a convex outline is outside one of its edges' lines. Where the outline runs straight on past the edge's
      // end, or all but, there is no corner to go round: the side's eave goes on from there as it was.
      const sides = [...run, ...(starts && !corner(i) ? [mitres[i]] : []), ...(ends && !corner(next) ? [against(mitres[next])] : [])]
      add(within([outOf(i, Math.max(stop, 0)), ...sides]))
      nodes.forEach((__, k) => k !== i && add(within([outOf(i, stop), outOf(k, 0), ...sides])))
      return
    }
    add(eave(i, Math.max(stop, 0), run))
    if (starts && corner(i)) add(eave((i + count - 1) % count, 0, [outOf(i, stop)]))
    if (ends && corner(next)) add(eave(next, 0, [outOf(i, stop)]))
  }
  nodes.forEach((_, i) => {
    if (faces[i] && edges[i].length > 0) for (const run of runsOf(faces[i], edges[i].length)) stopEdge(i, run)
  })
  return bands
}

/** An outline and the holes in it, as the clipper gives them, less a crumb of either. */
const ringsOf = (polygon: readonly Vec2[][]): Vec2[][] => {
  const [outer, ...holes] = polygon.map(cleaned)
  return outer.length ? [outer, ...holes.filter((hole) => hole.length)] : []
}

/**
 * An outline less the holes in it, in pieces with none: cut in two down the slope (`g`) through the middle of a hole, and
 * so on till every hole is open. A face has one outline, so a wall standing clear of its edges would leave no mark on it.
 */
function opened([outer, ...holes]: readonly Vec2[][], g: Vec2): Vec2[][] {
  if (!holes.length) return parted(outer)
  const tan = Math.hypot(g.x, g.z)
  const down = tan > 0 ? { x: g.x / tan, z: g.z / tan } : { x: 1, z: 0 }
  const across = { x: -down.z, z: down.x }
  const span = (n: Vec2, ring: readonly Vec2[]) => [Math.min(...ring.map((p) => p.x * n.x + p.z * n.z)), Math.max(...ring.map((p) => p.x * n.x + p.z * n.z))]
  const [low, high] = span(across, holes[0])
  const middle = (low + high) / 2
  const [[d0, d1], [a0, a1]] = [span(down, outer), span(across, outer)]
  const at = (d: number, a: number): Vec2 => ({ x: down.x * d + across.x * a, z: down.z * d + across.z * a })
  const halves = [a0 - 1, a1 + 1].map((side) => [at(d0 - 1, side), at(d1 + 1, side), at(d1 + 1, middle), at(d0 - 1, middle)])
  return halves.flatMap((half) =>
    clipped([outer], [...holes, half], ({ onGrid, back }) => polygonClipping.difference([onGrid(outer)], ...[...holes, half].map((ring) => [onGrid(ring)])).map((polygon) => ringsOf(polygon.map(back))))
      .filter((rings) => rings.length)
      .flatMap((rings) => opened(rings, g)),
  )
}

/**
 * The faces with the bands taken out, each on its own plane. A face the bands miss is the very face; one cut keeps its
 * winding and the outline it was cut from (`whole`); one cut in two, or with a hole cut in it, is several; one wholly in a
 * band is gone. Cut on the clipper's grid, every corner of the faces put back where it was and the new ones shared bit for
 * bit between faces; where the clipper gives up even so, the faces stay as they were. When any face splits or goes, every
 * face carries the plane it came from (`plane`), so slopes are still told apart by where they came from (a butterfly's A and
 * B, a dormer's face); unless `tag` is false (a mansard drawn as its hip, whose faces carry no plane: pitchHandles reads that).
 */
export function clipFaces(faces: readonly SlopeFace[], bands: readonly StopBand[], tag = true): SlopeFace[] {
  if (bands.length === 0) return [...faces]
  const polygons = faces.map((face) => face.polygon)
  let pieces: (Vec2[][] | null)[]
  try {
    pieces = clipped(polygons, bands, ({ onGrid, back }) =>
      polygons.map((polygon) => polygonClipping.difference([onGrid(polygon)], ...bands.map((band) => [onGrid(band)])).map((rings) => ringsOf(rings.map(back)))),
    ).map((left, i) => {
      const area = signedArea(polygons[i])
      const kept = left.filter((rings) => rings.length)
      if (kept.length === 1 && kept[0].length === 1 && Math.abs(Math.abs(signedArea(kept[0][0])) - Math.abs(area)) < 1e-8) return null
      return kept.flatMap((rings) => opened(rings, faces[i].g)).map((piece) => (Math.sign(signedArea(piece)) === Math.sign(area) ? piece : [...piece].reverse()))
    })
  } catch (error) {
    warnOnce('A roof could not be cut back to a taller wall; it is drawn uncut.', error)
    return [...faces]
  }
  if (pieces.every((left) => left === null)) return [...faces]
  const changed = pieces.some((left) => left !== null && left.length !== 1)
  return faces.flatMap((face, i) => {
    const plane = tag && changed && face.plane === undefined ? { plane: i } : {}
    const left = pieces[i]
    return left === null ? [{ ...face, ...plane }] : left.map((polygon) => ({ ...face, polygon, whole: face.whole ?? face.polygon, ...plane }))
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
      // A corner given twice, a last bit apart, has no side between: it bounds nothing.
      if (Math.hypot(q.x - p.x, q.z - p.z) < 1e-9) continue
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
