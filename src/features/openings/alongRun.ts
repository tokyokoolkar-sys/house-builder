// v44 (SPEC v44 E2): the pointer read along an opening's run, so a drag or a resize carries on across the joints the
// opening may cross. Pure: the handles and the drag only report where the pointer is.
import { Plane, Ray, Vector3 } from 'three'
import { OPENING_SNAP_STEP } from '../../core/constants'
import type { HouseDoc, Id, Opening, Vec2, Wall } from '../../core/types'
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

/** The world heights a wall's faces are met between. */
export type WallBand = (wall: Wall) => readonly [low: number, high: number]

/**
 * v44 (SPEC v44 E2): where a ray first meets the run itself, each wall's faces between the heights `band` gives it: the
 * ray's distance there, the run's metres there, whether that wall is curved, and how squarely the ray meets its face in
 * plan (1 head on, 0 along it); null when it meets none there. Each wall is read as its two upright faces
 * (planes along a straight wall, cylinders round a curved one), so the point read is the one the pointer is over. A
 * plane fixed at the press reads a turning run ever further behind the pointer the further it turns.
 */
export function alongRunOnSurface(run: readonly Segment[], ray: Ray, band: WallBand): { t: number; s: number; curved: boolean; facing: number } | null {
  const { origin: o, direction: d } = ray
  let best: { t: number; s: number; curved: boolean; facing: number } | null = null
  const flat = Math.hypot(d.x, d.z) || 1
  const consider = (seg: Segment, off: number, t: number) => {
    if (!(t > 0) || (best && t >= best.t)) return
    const y = o.y + d.y * t
    const [low, high] = band(seg.wall)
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
  return best
}

/** The steps the run is sampled at to find the point nearest a ray, then refined at about the nearest: finer than the size grid. */
const NEAR_STEP = 0.05
const FINE_STEP = 0.01

/** How much nearer than a point of the run's face another face may be met on the way to it, the point still seen: rounding. */
const SEEN_WITHIN = 0.01

const sight = new Ray()
const target = new Vector3()

/**
 * v44 (SPEC v44 E2): the run's metres whose point at `height` lies nearest the pointer on screen, among the points the
 * camera sees: the least angle from the ray seen from its origin, or for an orthographic camera the least distance from
 * it. A point is seen when nothing of the run, its walls as `band` has them drawn, stands between the camera and its face
 * turned to the camera. A pointer off the walls (past an end, above them) so holds the side at the nearest point of the
 * run in sight; null when none is.
 */
export function alongRunNearRay(run: readonly Segment[], ray: Ray, height: number, orthographic: boolean, band: WallBand): number | null {
  const { origin: o, direction: d } = ray
  /** How far off the ray the run's point at `s` is: an angle from the origin, or metres; Infinity behind the origin. */
  const offAt = (seg: Segment, s: number): number => {
    const p = pointAt(seg.wall, localAt(seg, s))
    const [x, y, z] = [p.x - o.x, height - o.y, p.z - o.z]
    const along = x * d.x + y * d.y + z * d.z
    if (!orthographic && along <= 0) return Infinity
    return Math.sqrt(Math.max(0, x * x + y * y + z * z - along * along)) / (orthographic ? 1 : along)
  }
  const seen = (seg: Segment, s: number): boolean => {
    const local = localAt(seg, s)
    const [p, n] = [pointAt(seg.wall, local), wallLeftNormalAt(seg.wall, local)]
    const sides = wallSides(seg.wall)
    // The face turned to the camera: towards its origin, or against its direction for an orthographic one.
    const toward = orthographic ? -(d.x * n.x + d.z * n.z) : (o.x - p.x) * n.x + (o.z - p.z) * n.z
    const face = toward >= 0 ? sides.left : -sides.right
    target.set(p.x + n.x * face, height, p.z + n.z * face)
    if (orthographic) sight.origin.copy(target).addScaledVector(d, -1000)
    else sight.origin.copy(o)
    const distance = target.distanceTo(sight.origin)
    sight.direction.copy(target).sub(sight.origin).normalize()
    const first = alongRunOnSurface(run, sight, band)
    return !first || first.t >= distance - SEEN_WITHIN
  }
  // Every sample by how near it lies, then the nearest seen, then refined about it among those seen.
  const samples: { seg: Segment; s: number; off: number }[] = []
  for (const seg of run) {
    const count = Math.max(1, Math.ceil((seg.to - seg.from) / NEAR_STEP))
    for (let i = 0; i <= count; i++) {
      const s = seg.from + ((seg.to - seg.from) * i) / count
      const off = offAt(seg, s)
      if (off < Infinity) samples.push({ seg, s, off })
    }
  }
  samples.sort((one, other) => one.off - other.off)
  const near = samples.find((sample) => seen(sample.seg, sample.s))
  if (!near) return null
  let best = near
  const [from, to] = [Math.max(near.seg.from, near.s - NEAR_STEP), Math.min(near.seg.to, near.s + NEAR_STEP)]
  for (let i = 0; from + i * FINE_STEP <= to + 1e-9; i++) {
    const s = from + i * FINE_STEP
    const off = offAt(near.seg, s)
    if (off < best.off && seen(near.seg, s)) best = { seg: near.seg, s, off }
  }
  return best.s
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
