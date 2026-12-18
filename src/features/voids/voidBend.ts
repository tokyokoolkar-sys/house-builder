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

/** The walls a void's edge may follow: its own level's and the level below's. */
export function bendWalls(doc: HouseDoc, levelId: Id): Wall[] {
  const index = levelIndex(doc, levelId)
  const below = index > 0 ? wallsOnLevel(doc, doc.levels[index - 1].id) : []
  return [...wallsOnLevel(doc, levelId), ...below]
}

/**
 * The bulge that lays edge a→b on a curved wall's circle, the pointer at `pointer`: when both ends lie within
 * CIRCLE_END_REACH of the circle and the edge's middle as the pointer bends it within CIRCLE_MIDDLE_REACH of the wall.
 * The arc has the circle's radius (so with both ends on the circle it is the circle itself), bows to the pointer's side
 * and is never more than a half circle. The wall the middle comes nearest wins; null when none catches it.
 */
export function wallCircleBulge(a: Vec2, b: Vec2, pointer: Vec2, walls: readonly Wall[]): number | null {
  const chord = distance(a, b)
  if (chord === 0) return null
  // The chord's left normal: a positive bulge bows that way (walls/arc).
  const left = { x: (b.z - a.z) / chord, z: -(b.x - a.x) / chord }
  const away = (pointer.x - (a.x + b.x) / 2) * left.x + (pointer.z - (a.z + b.z) / 2) * left.z
  if (away === 0) return null
  // The edge's middle as the pointer bends it: on the chord's bisector, level with the pointer.
  const middle = { x: (a.x + b.x) / 2 + left.x * away, z: (a.z + b.z) / 2 + left.z * away }
  let best: { bulge: number; off: number } | null = null
  for (const wall of walls) {
    const arc = arcOf(wall)
    if (!arc) continue
    const { center, radius } = arc
    const offCircle = (p: Vec2) => Math.abs(distance(p, center) - radius)
    if (offCircle(a) > CIRCLE_END_REACH || offCircle(b) > CIRCLE_END_REACH) continue
    // The circle bows away from its centre: a bend towards the centre is not on it (a half circle's centre is on the chord).
    const centre = (center.x - (a.x + b.x) / 2) * left.x + (center.z - (a.z + b.z) / 2) * left.z
    if (Math.abs(centre) > 1e-6 && Math.sign(centre) === Math.sign(away)) continue
    const off = distance(middle, pointAt(wall, closestAlong(wall, middle)))
    if (off > CIRCLE_MIDDLE_REACH) continue
    // r - √(r² - (c/2)²); a chord as long as the diameter (or, off the circle, a hair longer) is a half circle.
    const sagitta = Math.min(chord / 2, radius - Math.sqrt(Math.max(0, radius * radius - (chord * chord) / 4)))
    if (!best || off < best.off) best = { bulge: Math.sign(away) * sagitta, off }
  }
  return best?.bulge ?? null
}
