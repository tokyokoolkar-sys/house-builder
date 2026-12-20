// v44 (SPEC v44 E2): the pointer read along an opening's run, so a drag or a resize carries on across the joints the
// opening may cross. Pure: the handles and the drag only report where the pointer is.
import { Plane, Ray, Vector3 } from 'three'
import { OPENING_SNAP_STEP } from '../../core/constants'
import type { HouseDoc, Id, Opening, Vec2 } from '../../core/types'
import { wallSides } from '../../core/wallFaces'
import { arcLength, arcOf, closestAlong, pointAt } from '../walls/arc'
import { wallLeftNormalAt } from '../walls/wallMath'
import { crosses, localAt, runAt, wholeRun, type Segment } from './runs'

/**
 * The run an opening may move and size along: its wall's whole run, in its wall's frame; its wall alone for a shape
 * that crosses no joint (SPEC v44 rule 3b). Empty when its wall is gone.
 */
export function runOf(doc: HouseDoc, opening: Opening): readonly Segment[] {
  const wall = doc.walls[opening.wallId]
  if (!wall) return []
  return crosses(opening) ? wholeRun(doc, wall) : [{ wall, from: 0, to: arcLength(wall), reversed: false }]
}

/** The run's metres nearest a point, held to the run's two ends. */
export function alongRunAt(run: readonly Segment[], point: Vec2): number {
  let best = { s: 0, d: Infinity }
  for (const seg of run) {
    const local = closestAlong(seg.wall, point)
    const p = pointAt(seg.wall, local)
    const d = Math.hypot(p.x - point.x, p.z - point.z)
    if (d < best.d) best = { s: runAt(seg, local), d }
  }
  return best.s
}

/** How far a surface hit may land off the face it was solved on and still count as on it: rounding only. */
const ON_FACE = 1e-6

/**
 * v44 (SPEC v44 E2): where a pointer ray first meets the run itself, between heights `low` and `high`: the run's metres
 * there, whether that wall is curved, and how squarely the ray meets its face in plan (1 head on, 0 along it); null
 * when it meets none there. Each wall is read as its two upright faces
 * (planes along a straight wall, cylinders round a curved one), so the point read is the one the pointer is over. A
 * plane fixed at the press reads a turning run ever further behind the pointer the further it turns.
 */
export function alongRunOnSurface(run: readonly Segment[], ray: Ray, low: number, high: number): { s: number; curved: boolean; facing: number } | null {
  const { origin: o, direction: d } = ray
  let best: { t: number; s: number; curved: boolean; facing: number } | null = null
  const flat = Math.hypot(d.x, d.z) || 1
  const consider = (seg: Segment, off: number, t: number) => {
    if (!(t > 0) || (best && t >= best.t)) return
    const y = o.y + d.y * t
    if (y < low || y > high) return
    const p = { x: o.x + d.x * t, z: o.z + d.z * t }
    const local = closestAlong(seg.wall, p)
    const on = pointAt(seg.wall, local)
    // On the face's line or circle, but past the wall's ends: another wall's business, or none.
    if (Math.abs(Math.hypot(on.x - p.x, on.z - p.z) - Math.abs(off)) > ON_FACE * Math.max(1, Math.hypot(p.x, p.z))) return
    // The face's normal there is the line's: across the wall, from its line to the hit.
    const n = wallLeftNormalAt(seg.wall, local)
    best = { t, s: runAt(seg, local), curved: arcOf(seg.wall) !== null, facing: Math.abs(d.x * n.x + d.z * n.z) / flat }
  }
  for (const seg of run) {
    const wall = seg.wall
    const sides = wallSides(wall)
    const arc = arcOf(wall)
    // Each face, as signed metres along the wall's left normal.
    for (const off of [sides.left, -sides.right]) {
      if (arc) {
        // The face's circle: the arc's middle carried off along its normal there.
        const mid = arcLength(wall) / 2
        const [p, n] = [pointAt(wall, mid), wallLeftNormalAt(wall, mid)]
        const radius = Math.hypot(p.x + n.x * off - arc.center.x, p.z + n.z * off - arc.center.z)
        // |o + t d - c|² = r² in plan.
        const [ox, oz] = [o.x - arc.center.x, o.z - arc.center.z]
        const qa = d.x * d.x + d.z * d.z
        const qb = 2 * (ox * d.x + oz * d.z)
        const qc = ox * ox + oz * oz - radius * radius
        const disc = qb * qb - 4 * qa * qc
        if (qa < 1e-12 || disc < 0) continue
        const root = Math.sqrt(disc)
        consider(seg, off, (-qb - root) / (2 * qa))
        consider(seg, off, (-qb + root) / (2 * qa))
      } else {
        // The upright plane through the face: the line a→b carried `off` along its left normal.
        const n = wallLeftNormalAt(wall, 0)
        const facing = d.x * n.x + d.z * n.z
        if (Math.abs(facing) < 1e-12) continue
        consider(seg, off, ((wall.a.x + n.x * off - o.x) * n.x + (wall.a.z + n.z * off - o.z) * n.z) / facing)
      }
    }
  }
  const found = best as { t: number; s: number; curved: boolean; facing: number } | null
  return found && { s: found.s, curved: found.curved, facing: found.facing }
}

/** The step the run is sampled at to find the point nearest a ray: finer than the size grid. */
const NEAR_STEP = 0.02

/** How far from a point of the run the run's own face first met on the way to it may be, for that point to be seen. */
const SEEN_WITHIN = 0.15

const sight = new Ray()
const target = new Vector3()

/**
 * v44 (SPEC v44 E2): the run's metres whose point at `height` lies nearest the pointer on screen, among the points the
 * camera sees (the run's own walls hide the rest): the least angle from the ray seen from its origin, or for an
 * orthographic camera the least distance from it. A pointer off the walls (past an end, above them) so holds the side at
 * the nearest point of the run in sight; null when none is.
 */
export function alongRunNearRay(run: readonly Segment[], ray: Ray, height: number, orthographic: boolean): number | null {
  if (!run.length) return null
  const { origin: o, direction: d } = ray
  const [from, to] = [run[0].from, run.at(-1)!.to]
  const count = Math.max(1, Math.ceil((to - from) / NEAR_STEP))
  let best = { s: from, off: Infinity }
  for (let i = 0; i <= count; i++) {
    const s = from + ((to - from) * i) / count
    const seg = run.find((one) => s >= one.from - 1e-9 && s <= one.to + 1e-9)!
    const p = pointAt(seg.wall, localAt(seg, s))
    const [x, y, z] = [p.x - o.x, height - o.y, p.z - o.z]
    const along = x * d.x + y * d.y + z * d.z
    if (!orthographic && along <= 0) continue
    const off = Math.sqrt(Math.max(0, x * x + y * y + z * z - along * along)) / (orthographic ? 1 : along)
    if (off >= best.off) continue
    // Seen: the first of the run's faces on the way to it is its own.
    target.set(p.x, height, p.z)
    if (orthographic) sight.origin.copy(target).addScaledVector(d, -1000)
    else sight.origin.copy(o)
    sight.direction.copy(target).sub(sight.origin).normalize()
    const first = alongRunOnSurface(run, sight, -Infinity, Infinity)
    if (first && Math.abs(first.s - s) > SEEN_WITHIN) continue
    best = { s, off }
  }
  return best.off === Infinity ? null : best.s
}

/** A centre under the pointer, on the move grid from the run's anchor and held within the run ("+ 0": no -0). */
export function snapAlongRun(run: readonly Segment[], s: number): number {
  if (!run.length) return s
  const snapped = Math.round(s / OPENING_SNAP_STEP) * OPENING_SNAP_STEP
  return Math.min(run.at(-1)!.to, Math.max(run[0].from, snapped)) + 0
}

const UP = new Vector3(0, 1, 0)
const plane = new Plane()
const hit = new Vector3()

/** The run's metres under a pointer ray, read where it crosses the level plane at `height`; null when it misses it. */
export function alongUnderRay(run: readonly Segment[], ray: Ray, height: number): number | null {
  // A plane's constant is minus its height along the normal.
  plane.set(UP, -height)
  if (!run.length || !ray.intersectPlane(plane, hit)) return null
  return alongRunAt(run, { x: hit.x, z: hit.z })
}

/** The wall of the run at its metres `s`, and how far along that wall; the end walls past the run's ends. */
export function wallAt(run: readonly Segment[], s: number): { wallId: Id; along: number } {
  const seg = run.find((one) => s >= one.from - 1e-9 && s <= one.to + 1e-9) ?? (s < run[0].from ? run[0] : run.at(-1)!)
  return { wallId: seg.wall.id, along: Math.min(arcLength(seg.wall), Math.max(0, localAt(seg, s))) }
}
