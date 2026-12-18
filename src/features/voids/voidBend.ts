// v39 (SPEC v39 rule 3): a void edge's bend caught by a curved wall's circle, a wall of the void's level or the level
// below, so a void over a round room follows its walls exactly. Pure; voids/VoidMeshes' bend handles use it.
import { distance } from '../../core/geometry'
import { levelIndex, wallsOnLevel } from '../../core/levels'
import type { HouseDoc, Id, Vec2, Wall } from '../../core/types'
import { arcOf, closestAlong, pointAt } from '../walls/arc'

/** how near the wall's circle both ends of the edge must lie */
export const CIRCLE_END_REACH = 0.1
/** how near the wall itself the edge's middle, as the pointer bends it, must come */
export const CIRCLE_MIDDLE_REACH = 0.3

/** The walls a void's edge may follow: its own level's and the level below's, each once (a tall wall is on both). */
export function bendWalls(doc: HouseDoc, levelId: Id): Wall[] {
  const index = levelIndex(doc, levelId)
  const below = index > 0 ? wallsOnLevel(doc, doc.levels[index - 1].id) : []
  return [...new Map([...wallsOnLevel(doc, levelId), ...below].map((wall) => [wall.id, wall])).values()]
}

/**
 * The bulge that lays edge a→b on a curved wall's circle, the pointer at `pointer`: when both ends lie within
 * CIRCLE_END_REACH of the circle and the edge's middle as the pointer bends it within CIRCLE_MIDDLE_REACH of the wall.
 * The arc runs through both ends and the point where the circle crosses the edge's middle line nearest the pointer
 * (which must be within CIRCLE_MIDDLE_REACH of it), so its middle lies on the wall and, with both ends on the circle, it
 * is the circle itself; ends off the circle leave it off by about as much (phase 2 review). Never more than a half
 * circle. The wall the middle comes nearest wins; null when none catches it.
 */
export function wallCircleBulge(a: Vec2, b: Vec2, pointer: Vec2, walls: readonly Wall[]): number | null {
  const chord = distance(a, b)
  if (chord === 0) return null
  // The chord's left normal: a positive bulge bows that way (walls/arc).
  const left = { x: (b.z - a.z) / chord, z: -(b.x - a.x) / chord }
  const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
  const away = (pointer.x - mid.x) * left.x + (pointer.z - mid.z) * left.z
  // The edge's middle as the pointer bends it: on the chord's bisector, level with the pointer.
  const middle = { x: mid.x + left.x * away, z: mid.z + left.z * away }
  let best: { bulge: number; off: number } | null = null
  for (const wall of walls) {
    const arc = arcOf(wall)
    if (!arc) continue
    const { center, radius } = arc
    const offCircle = (p: Vec2) => Math.abs(distance(p, center) - radius)
    if (offCircle(a) > CIRCLE_END_REACH || offCircle(b) > CIRCLE_END_REACH) continue
    const off = distance(middle, pointAt(wall, closestAlong(wall, middle)))
    if (off > CIRCLE_MIDDLE_REACH) continue
    // The middle line mid + left·s meets the circle where s² + 2ks + c = 0.
    const k = (mid.x - center.x) * left.x + (mid.z - center.z) * left.z
    const c = (mid.x - center.x) ** 2 + (mid.z - center.z) ** 2 - radius * radius
    const d = k * k - c
    if (d < 0) continue
    const s = [-k - Math.sqrt(d), -k + Math.sqrt(d)].sort((p, q) => Math.abs(p - away) - Math.abs(q - away))[0]
    if (Math.abs(s - away) > CIRCLE_MIDDLE_REACH || s === 0) continue
    if (!best || off < best.off) best = { bulge: Math.sign(s) * Math.min(Math.abs(s), chord / 2), off }
  }
  return best?.bulge ?? null
}
