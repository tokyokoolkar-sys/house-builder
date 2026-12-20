// v44 (SPEC v44 E2): the pointer read along an opening's run, so a drag or a resize carries on across the joints the
// opening may cross. Pure: the handles and the drag only report where the pointer is.
import { Plane, Vector3, type Ray } from 'three'
import { OPENING_SNAP_STEP } from '../../core/constants'
import type { HouseDoc, Id, Opening, Vec2 } from '../../core/types'
import { arcLength, closestAlong, pointAt } from '../walls/arc'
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
