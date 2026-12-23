// v51 (SPEC v51 rule 15): a cone roof that taller walls cut into, on the plan. What is left of it is clipped once
// (coneLeft), then divided along lines out from its tip: one through every point of its eave, where its flat sides meet,
// and one through every corner of what is left. Between two such lines every edge of what is left runs right across, so it
// falls into tiles with no clipping at all, and two tiles that meet share the very points between them: raised, they are
// one closed solid. Pure.
import polygonClipping from 'polygon-clipping'
import { pointInPolygon, signedArea } from '../../core/geometry'
import { cleaned, clipped } from '../../core/safeClip'
import type { Vec2 } from '../../core/types'
import { warnOnce } from '../../core/warnOnce'

/** the cutter's corners (WELD, core/csg.ts): two points it takes for one are one here, so no tile it is given is flat */
const WELD = 1e5
/** m: a corner this little off a line out from the tip is on it */
const ON_RAY = 1e-6

/**
 * The outlines of what `cuts` leave of a cone drawn on `ring`, holes in it among them: a point lies in it when an odd
 * number of them go round it (inLoops). The ring itself where the clipper gives up. The mesh and the surface both read it.
 */
export function coneLeft(ring: readonly Vec2[], cuts: readonly (readonly Vec2[])[]): (readonly Vec2[])[] {
  if (!cuts.length) return [ring]
  try {
    return clipped([ring], cuts, ({ onGrid, back }) =>
      polygonClipping
        .difference([onGrid(ring)], ...cuts.map((cut) => [onGrid(cut)]))
        .flatMap((polygon) => polygon.map((loop) => cleaned(back(loop))))
        .filter((loop) => loop.length),
    )
  } catch (error) {
    warnOnce('A cone roof could not be cut at a taller wall; it is drawn whole.', error)
    return [ring]
  }
}

export const inLoops = (p: Vec2, loops: readonly (readonly Vec2[])[]): boolean => loops.filter((loop) => pointInPolygon(p, loop)).length % 2 === 1

/** A cut cone on the plan; corners are places in `points`, the first its tip. */
export interface ConeCells {
  points: Vec2[]
  /** triangles, each on the cone's flat side between the eave's points `side` and the next; x to z counter-clockwise */
  tiles: { corners: [number, number, number]; side: number }[]
  /** the edges of what is left, its eave's among them, what is outside on the right looking along each (x to z counter-clockwise) */
  edges: [number, number][]
}

/** A line out from the tip, and the points on it: the tip, then outward. */
interface Ray {
  turn: number
  out: Vec2
  side: number
  points: number[]
}

/** An edge of what is left where it crosses the gap after a ray: its point on that ray, and on the next. */
type Across = readonly [number, number]

/** The cone round `center` drawn on `ring`, of which `loops` are left (coneLeft). */
export function coneCells(center: Vec2, ring: readonly Vec2[], loops: readonly (readonly Vec2[])[]): ConeCells {
  const way = Math.sign(signedArea(ring)) || 1
  const points: Vec2[] = []
  const names = new Map<string, number>()
  const place = (n: number) => Math.round(Math.fround(n) * WELD)
  const nameOf = (p: Vec2): number => {
    const key = `${place(p.x)},${place(p.z)}`
    let name = names.get(key)
    if (name === undefined) names.set(key, (name = points.push(p) - 1))
    return name
  }
  const tip = nameOf(center)
  const outTo = (name: number) => Math.hypot(points[name].x - center.x, points[name].z - center.z)

  // The lines, in order round the tip from the eave's first point, the way the eave runs.
  const angle = (p: Vec2) => way * Math.atan2(p.z - center.z, p.x - center.x)
  const turnOf = (p: Vec2) => (angle(p) - angle(ring[0]) + 4 * Math.PI) % (2 * Math.PI)
  const rayTo = (p: Vec2, turn: number, side: number): Ray => {
    const length = Math.hypot(p.x - center.x, p.z - center.z)
    return { turn, out: { x: (p.x - center.x) / length, z: (p.z - center.z) / length }, side, points: [] }
  }
  const eave = ring.map((p, side) => rayTo(p, side === 0 ? 0 : turnOf(p), side))
  const rays = [...eave]
  const reach = Math.max(...ring.map((p) => Math.hypot(p.x - center.x, p.z - center.z)))
  const rayOf = new Map<number, Ray>()
  /** Whether a line so far round is one already there, for a corner as far out as the eave. */
  const same = (a: number, b: number) => Math.abs(((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * reach <= ON_RAY
  const corners = [...new Set(loops.flat().map(nameOf))].filter((name) => name !== tip).map((name) => ({ name, turn: turnOf(points[name]) }))
  corners.sort((a, b) => a.turn - b.turn)
  let side = 0
  let last: Ray | undefined
  for (const { name, turn } of corners) {
    while (side + 1 < eave.length && eave[side + 1].turn <= turn) side++
    const known = [eave[side], eave[(side + 1) % eave.length], ...(last ? [last] : [])].find((ray) => same(ray.turn, turn))
    if (!known) rays.push((last = rayTo(points[name], turn, side)))
    rayOf.set(name, known ?? last!)
  }
  rays.sort((a, b) => a.turn - b.turn)
  const at = new Map(rays.map((ray, k) => [ray, k]))
  const next = (k: number) => (k + 1) % rays.length

  // Every edge, from its line on to the next until the one its other end is on. One along a line crosses no gap.
  const gaps: Across[][] = rays.map(() => [])
  for (const loop of loops)
    loop.forEach((a, i) => {
      let [from, to] = [nameOf(a), nameOf(loop[(i + 1) % loop.length])]
      if (from === tip || to === tip) return
      let [k, end] = [at.get(rayOf.get(from)!)!, at.get(rayOf.get(to)!)!]
      if (k === end) return
      if ((rays[end].turn - rays[k].turn + 2 * Math.PI) % (2 * Math.PI) > Math.PI) [from, to, k, end] = [to, from, end, k]
      const [p, q] = [points[from], points[to]]
      const d = { x: q.x - p.x, z: q.z - p.z }
      const twice = (p.x - center.x) * d.z - (p.z - center.z) * d.x
      for (let here = from; k !== end; k = next(k)) {
        const { out, points: on } = rays[next(k)]
        let there = to
        if (next(k) !== end) {
          const far = twice / (out.x * d.z - out.z * d.x)
          // Along an axis it stays on its line to the last bit.
          there = nameOf({ x: d.x === 0 ? p.x : center.x + out.x * far, z: d.z === 0 ? p.z : center.z + out.z * far })
        }
        on.push(there)
        rays[k].points.push(here)
        gaps[k].push([here, there])
        here = there
      }
    })
  for (const [name, ray] of rayOf) ray.points.push(name)
  for (const ray of rays) ray.points = [tip, ...[...new Set(ray.points)].filter((name) => name !== tip).sort((a, b) => outTo(a) - outTo(b))]

  const tiles: ConeCells['tiles'] = []
  // Two edges back to back, along a slit too narrow for a tile, are none.
  const edges = new Map<string, [number, number]>()
  const addEdge = (a: number, b: number) => {
    if (a === b) return
    const [from, to] = way > 0 ? [a, b] : [b, a]
    if (!edges.delete(`${to},${from}`)) edges.set(`${from},${to}`, [from, to])
  }
  // How often the stretch after each point of a line has a tile on its far side, less those on its near side.
  const beside = rays.map((ray) => ray.points.map(() => 0))
  /** A tile's side along a line, from one of its points to another; `far`: 1 for the tile after the line, -1 before it. */
  const along = (k: number, from: number, to: number, far: number): number[] => {
    const on = rays[k].points
    const [i, j] = [on.indexOf(from), on.indexOf(to)]
    for (let s = Math.min(i, j); s < Math.max(i, j); s++) beside[k][s] += i < j ? far : -far
    return i <= j ? on.slice(i, j + 1) : on.slice(j, i + 1).reverse()
  }
  gaps.forEach((gap, k) => {
    // From the outside in, past every edge from out of it to in, or back out.
    gap.sort(([a, b], [c, d]) => outTo(c) + outTo(d) - outTo(a) - outTo(b))
    gap.forEach(([a, b], i) => (i % 2 === 0 ? addEdge(a, b) : addEdge(b, a)))
    for (let i = 0; i < gap.length; i += 2) {
      const [outer, inner] = [gap[i], gap[i + 1] ?? [tip, tip]]
      const [left, right] = [along(k, inner[0], outer[0], 1), along(next(k), inner[1], outer[1], -1)]
      for (let [l, r] = [0, 0]; l + 1 < left.length || r + 1 < right.length; ) {
        // On along the side whose next point is nearer the tip; off the tip along each first, or the tile would be flat.
        const onLeft = r + 1 >= right.length || (l + 1 < left.length && (left[l] === tip || (right[r] !== tip && outTo(left[l + 1]) <= outTo(right[r + 1]))))
        const [a, b, c] = [left[l], onLeft ? left[l + 1] : right[r + 1], right[r]]
        if (new Set([a, b, c]).size === 3) tiles.push({ corners: way > 0 ? [a, b, c] : [a, c, b], side: rays[k].side })
        if (onLeft) l++
        else r++
      }
    }
  })
  beside.forEach((counts, k) => {
    const on = rays[k].points
    counts.forEach((count, s) => count !== 0 && (count > 0 ? addEdge(on[s], on[s + 1]) : addEdge(on[s + 1], on[s])))
  })
  return { points, tiles, edges: [...edges.values()] }
}
