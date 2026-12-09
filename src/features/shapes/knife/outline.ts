// The knife's outline rules (SPEC v10 Q15) and the prism a pushed outline makes (Q16). Points are (along, up) on one
// wall face, as face.ts measures them. Pure.
import { isSimplePolygon, segmentsIntersect } from '../../../core/geometry'
import type { FreeShape, HouseDoc, Id, Vec2 } from '../../../core/types'
import { followWall } from '../attach'
import type { Pushed } from '../push'
import { newShape } from '../shapeRules'
import { onFace, type Face } from './face'

/** closer than this, two points of the grid are the same point */
const SAME = 1e-9

export const samePoint = (p: Vec2, q: Vec2): boolean => Math.abs(p.x - q.x) < SAME && Math.abs(p.z - q.z) < SAME

/**
 * Whether `p` may be the next point of an open outline: on the face, not a point it already has, and its edge from
 * the last point meeting no other edge.
 */
export function canAdd(face: Face, points: readonly Vec2[], p: Vec2): boolean {
  if (!onFace(face, p) || points.some((q) => samePoint(q, p))) return false
  const last = points.at(-1)
  if (!last) return true
  // An edge that does not end at the last point must not meet the new edge at all.
  for (let i = 0; i + 2 < points.length; i++) if (segmentsIntersect(points[i], points[i + 1], last, p)) return false
  // The edge that does end there overlaps it only when the outline turns straight back.
  const before = points.at(-2)
  if (!before) return true
  const cross = (last.x - before.x) * (p.z - before.z) - (last.z - before.z) * (p.x - before.x)
  const back = (before.x - last.x) * (p.x - last.x) + (before.z - last.z) * (p.z - last.z)
  return !(Math.abs(cross) < SAME && back > 0)
}

/** Whether the outline may close: 3 points or more, some area, and no edge crossing another. */
export const canClose = (points: readonly Vec2[]): boolean => isSimplePolygon(points)

/** The middle of the outline's extent: where the prism is attached, and where the push arrow stands. */
export function outlineCentre(points: readonly Vec2[]): Vec2 {
  const xs = points.map((p) => p.x)
  const zs = points.map((p) => p.z)
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 }
}

const tidy = (metres: number) => Math.round(metres * 1e9) / 1e9 + 0

/**
 * The prism a closed outline on `face` makes when pushed (SPEC v10 Q16): attached to the wall at the outline's
 * centre, lifted to the outline's lowest point, `size` x and y the outline's extent and z the depth. Its outline is
 * stored about that centre in the prism's own frame, whose x runs a → b on a wall's right face and b → a on its left
 * (that face looks the other way). It takes the finish of that side of the wall, and keeps it as a cut too, for
 * the day it is pushed out into a solid.
 */
export function knifePrism(doc: HouseDoc, face: Face, points: readonly Vec2[], push: Pushed, id: Id): FreeShape {
  const wall = doc.walls[face.wallId]
  const centre = outlineCentre(points)
  const xs = points.map((p) => p.x)
  const zs = points.map((p) => p.z)
  const sense = face.side === 'right' ? 1 : -1
  return followWall(doc, {
    ...newShape(id, wall.levelId, 'prism', push.mode, { x: 0, z: 0 }),
    lift: tidy(Math.min(...zs)),
    size: { x: tidy(Math.max(...xs) - Math.min(...xs)), y: tidy(Math.max(...zs) - Math.min(...zs)), z: push.depth },
    finish: structuredClone(wall.finish[face.side]),
    outline: points.map((p) => ({ x: tidy(sense * (p.x - centre.x)), z: tidy(p.z - centre.z) })),
    attach: { wallId: face.wallId, offset: tidy(centre.x), side: face.side },
  })
}
