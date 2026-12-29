// The numbers behind the group's gestures: snapping, the turn of the ring and where it lies, and
// what a screen rectangle or a drawn line holds. Pure.
import { clipShapes, isEmptyClip, type Clip } from '../../core/group'
import { clipCentre, clipPoints } from '../../core/groupActions'
import { levelBase } from '../../core/levels'
import type { HouseDoc, Vec2 } from '../../core/types'
import { METRE_STEPS, snapValue } from '../arrowMath'

export interface Screen {
  x: number
  y: number
}

const metres = { min: -Infinity, max: Infinity, ...METRE_STEPS }

export const snapOffset = ({ x, z }: Vec2, fine: boolean): Vec2 => ({ x: snapValue(x, metres, fine), z: snapValue(z, metres, fine) })

/** The turn about `centre` from one point to another, the short way; positive is +x toward +z. */
export function turnAngle(centre: Vec2, from: Vec2, to: Vec2): number {
  const turn = Math.atan2(to.z - centre.z, to.x - centre.x) - Math.atan2(from.z - centre.z, from.x - centre.x)
  return Math.atan2(Math.sin(turn), Math.cos(turn))
}

/** The turn in snapped degrees. Quarter-only groups (stairs, square columns) have no finer step. */
export function turnDegrees(angle: number, fine: boolean, quarterOnly: boolean): number {
  const step = quarterOnly ? 90 : 15
  return snapValue((angle * 180) / Math.PI, { min: -180, max: 180, step, fineStep: quarterOnly ? 90 : 0.1 }, fine)
}

/** how far outside the footprint the ring lies */
const RING_MARGIN = 0.4

/** v57: whether something carried by its own drag is drawn elsewhere than where it stands. Only pressed, it is not yet. */
export const isAway = (drawn: { at: Vec2 }, stored: { at: Vec2 } | undefined): boolean => !stored || drawn.at.x !== stored.at.x || drawn.at.z !== stored.at.z

export interface Ring {
  centre: Vec2
  radius: number
  /** the floor of the group's lowest level */
  y: number
}

export function ringOf(doc: HouseDoc, clip: Clip): Ring | null {
  // A shape on its own turns by its own three rings instead (SPEC v10 Q12).
  if (clipShapes(clip).length === 1 && isEmptyClip({ ...clip, shapes: [] })) return null
  const points = clipPoints(clip)
  if (points.length === 0) return null
  const xs = points.map((p) => p.x)
  const zs = points.map((p) => p.z)
  const diagonal = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs))
  // clip.levels is lowest first.
  return { centre: clipCentre(clip), radius: diagonal / 2 + RING_MARGIN, y: levelBase(doc, clip.levels[0].id) }
}

export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

export const rectOf = (a: Screen, b: Screen): Rect => ({
  left: Math.min(a.x, b.x),
  top: Math.min(a.y, b.y),
  right: Math.max(a.x, b.x),
  bottom: Math.max(a.y, b.y),
})

/** Whether every point shows inside the rectangle; null is a point behind the camera. */
export const allInside = ({ left, top, right, bottom }: Rect, points: readonly (Screen | null)[]): boolean =>
  points.length > 0 && points.every((p) => p !== null && p.x >= left && p.x <= right && p.y >= top && p.y <= bottom)

/** Whether `at` is within `reach` pixels of the line through these points; a null breaks the line. */
export function nearPath(at: Screen, path: readonly (Screen | null)[], reach: number): boolean {
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i]
    const b = path[i + 1]
    if (!a || !b) continue
    const [dx, dy] = [b.x - a.x, b.y - a.y]
    const length = dx * dx + dy * dy
    const t = length === 0 ? 0 : Math.min(1, Math.max(0, ((at.x - a.x) * dx + (at.y - a.y) * dy) / length))
    if (Math.hypot(at.x - a.x - t * dx, at.y - a.y - t * dy) <= reach) return true
  }
  return false
}
