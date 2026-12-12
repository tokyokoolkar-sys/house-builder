// Walls "up to roof" (SPEC v15 rules 17–19): a straight wall whose top follows the underside of the pitched roofs of
// its level along its line, from its foot; where no roof covers it, it keeps its own top. Pure.
import { bottomOf, levelBase, wallTop } from '../../core/levels'
import type { HouseDoc, RoofShape, Wall } from '../../core/types'
import { drawnStyle } from '../roofs/roofGeometry'
import { roofCreases, roofSurfaceAt } from '../roofs/surface'
import { arcOf } from './arc'

export const CURVED_TO_ROOF_MESSAGE = 'Up to roof needs a straight wall for now'

/** One corner of a raised top: `s` metres along the wall from a, `top` metres above the wall's own bottom. */
export interface TopPoint {
  s: number
  top: number
}

/** closer than this (m) is the same place, or the same height */
const SAME = 1e-9

/** The pitched roofs (any but flat, as drawn) of the wall's level. */
export const pitchedRoofsOf = (doc: HouseDoc, wall: Pick<Wall, 'levelId'>): RoofShape[] =>
  Object.values(doc.roofs).filter((roof) => roof.levelId === wall.levelId && drawnStyle(roof) !== 'flat')

/** The places along the wall's line (fractions, 0 to 1, in order) where a roof over it may bend, start or stop. */
function stations(doc: HouseDoc, wall: Wall, roofs: readonly RoofShape[]): number[] {
  const all = [0, 1, ...roofs.flatMap((roof) => roofCreases(doc, roof, wall.a, wall.b))].sort((p, q) => p - q)
  return all.filter((t, i) => i === 0 || t - all[i - 1] > SAME)
}

const pointOn = (wall: Wall, t: number) => ({ x: wall.a.x + (wall.b.x - wall.a.x) * t, z: wall.a.z + (wall.b.z - wall.a.z) * t })

/** The lowest underside of the roofs over the point at `t`, in metres above the wall's bottom; null where none covers it. */
function underAt(doc: HouseDoc, wall: Wall, roofs: readonly RoofShape[], t: number): number | null {
  const p = pointOn(wall, t)
  const floor = levelBase(doc, wall.levelId) + bottomOf(wall)
  let under: number | null = null
  for (const roof of roofs) {
    const surface = roofSurfaceAt(doc, roof, p)
    if (surface) under = Math.min(under ?? Infinity, surface.under - floor)
  }
  return under
}

/**
 * The stations with, added, every place where two roofs' undersides cross along the wall. Between two stations each
 * roof's underside is one straight line (or no roof there), so the lowest of them bends only where two lines cross.
 */
function withCrossings(doc: HouseDoc, wall: Wall, roofs: readonly RoofShape[], at: readonly number[]): number[] {
  if (roofs.length < 2) return [...at]
  const all = [...at]
  for (let i = 1; i < at.length; i++) {
    const [t0, t1] = [at[i - 1], at[i]]
    const [q1, q3] = [t0 + (t1 - t0) / 4, t0 + (3 * (t1 - t0)) / 4]
    // Each roof's line over the stretch, as its heights at the two ends.
    const lines = roofs.flatMap((roof) => {
      const [u1, u3] = [underAt(doc, wall, [roof], q1), underAt(doc, wall, [roof], q3)]
      if (u1 === null || u3 === null) return []
      const slope = (u3 - u1) / (q3 - q1)
      return [[u1 - slope * (q1 - t0), u3 + slope * (t1 - q3)] as const]
    })
    for (let a = 0; a < lines.length; a++) {
      for (let b = a + 1; b < lines.length; b++) {
        const [d0, d1] = [lines[a][0] - lines[b][0], lines[a][1] - lines[b][1]]
        if (d0 * d1 >= 0) continue
        const t = t0 + (d0 / (d0 - d1)) * (t1 - t0)
        if (t > t0 + SAME && t < t1 - SAME) all.push(t)
      }
    }
  }
  all.sort((p, q) => p - q)
  return all.filter((t, i) => i === 0 || t - all[i - 1] > SAME)
}

/** True when a pitched roof of the wall's level covers some of its line: the card offers "Up to roof" then (rule 17). */
export function roofCoversWall(doc: HouseDoc, wall: Wall): boolean {
  if (arcOf(wall)) return false
  const roofs = pitchedRoofsOf(doc, wall)
  if (!roofs.length) return false
  const at = stations(doc, wall, roofs)
  // Between two stations a roof covers all of it or none of it, so its middle tells.
  return at.some((t, i) => underAt(doc, wall, roofs, t) !== null || (i > 0 && underAt(doc, wall, roofs, (t + at[i - 1]) / 2) !== null))
}

/**
 * The top of an "up to roof" wall along its line, as straight pieces between its corners, from a to b; two corners at
 * one place are a step, where a roof starts or stops. The top follows the lowest roof underside over the line, and
 * never comes down below the wall's own top. Null when the wall is not up to roof, is curved, or nothing raises it.
 */
export function raisedTop(doc: HouseDoc, wall: Wall): TopPoint[] | null {
  if (!wall.toRoof || arcOf(wall)) return null
  const roofs = pitchedRoofsOf(doc, wall)
  if (!roofs.length) return null
  const own = wallTop(doc, wall) - bottomOf(wall)
  const length = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z)
  // v15: where two roofs' undersides cross, the lowest of them bends too.
  const at = withCrossings(doc, wall, roofs, stations(doc, wall, roofs))
  const points: TopPoint[] = []
  const push = (s: number, top: number) => {
    const last = points.at(-1)
    if (last && Math.abs(last.s - s) <= SAME && Math.abs(last.top - top) <= SAME) return
    points.push({ s, top })
  }
  for (let i = 1; i < at.length; i++) {
    const [t0, t1] = [at[i - 1], at[i]]
    // Straight between stations: two samples inside the stretch give its line, ends included.
    const [q1, q3] = [t0 + (t1 - t0) / 4, t0 + (3 * (t1 - t0)) / 4]
    const [u1, u3] = [underAt(doc, wall, roofs, q1), underAt(doc, wall, roofs, q3)]
    if (u1 === null || u3 === null) {
      push(t0 * length, own)
      push(t1 * length, own)
      continue
    }
    const slope = (u3 - u1) / (q3 - q1)
    const [h0, h1] = [u1 - slope * (q1 - t0), u3 + slope * (t1 - q3)]
    // Where the underside comes down to the wall's own top, the top stops following it.
    const cross = Math.abs(h1 - h0) > SAME ? t0 + ((own - h0) / (h1 - h0)) * (t1 - t0) : NaN
    push(t0 * length, Math.max(own, h0))
    if (cross > t0 + SAME && cross < t1 - SAME) push(cross * length, own)
    push(t1 * length, Math.max(own, h1))
  }
  // Corners in a straight line with their neighbours say nothing.
  const kept = points.filter((p, i) => {
    if (i === 0 || i === points.length - 1) return true
    const [a, b] = [points[i - 1], points[i + 1]]
    if (b.s - a.s <= SAME || p.s - a.s <= SAME || b.s - p.s <= SAME) return true
    return Math.abs(a.top + ((b.top - a.top) * (p.s - a.s)) / (b.s - a.s) - p.top) > 1e-7
  })
  return kept.some((p) => p.top > own + 1e-7) ? kept : null
}

/**
 * The straight piece of the raised top that the stretch of wall around `s` lies under: a stretch between two corners
 * is one straight line, and past the wall's ends the first or last line carries on.
 */
export function topLineAt(points: readonly TopPoint[], s: number): (at: number) => number {
  let i = 1
  while (i < points.length - 1 && points[i].s < s) i++
  const [a, b] = [points[i - 1], points[i]]
  if (b.s - a.s <= SAME) return () => Math.max(a.top, b.top)
  return (at: number) => a.top + ((b.top - a.top) * (at - a.s)) / (b.s - a.s)
}

/** The lowest the raised top comes over the stretch from `from` to `to` along the wall: what an opening there must stay under. */
export function lowestTopOver(points: readonly TopPoint[], from: number, to: number): number {
  const heights = points.filter((p) => p.s > from && p.s < to).map((p) => p.top)
  for (const s of [from, to]) {
    // Both sides of a step at the opening's edge count, the lower one inside.
    const line = topLineAt(points, s === from ? s + SAME : s - SAME)
    heights.push(line(s))
  }
  return Math.min(...heights)
}
