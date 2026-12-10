// Where a column catches on walls (SPEC v11 Q2f). Pure.
// A wall end holds the column's centre, as before v11. A wall face holds one of its sides flush; where two
// faces meet at a corner, both sides sit flush at once. These are object snaps: the column tool and the
// column drag pick from them with pickSnap, and fall back to the points grid.
import { wallsOnLevel } from '../../core/levels'
import type { HouseDoc, Id, Vec2 } from '../../core/types'
import { straightFaces, wallHalfThickness } from '../../core/wallFaces'
import type { SnapTarget } from '../snapping'

/**
 * The places a column `width` across can stand flush: each wall end (its centre on it), and, for each
 * face of each straight wall, the line half a column out from that face, running past the face's ends by
 * as much again so two of them cross at an outer corner. Each target's mark says what to show.
 */
export function columnSnapTargets(doc: HouseDoc, levelId: Id, width: number): SnapTarget[] {
  const out = width / 2
  const targets: SnapTarget[] = []
  for (const wall of wallsOnLevel(doc, levelId)) {
    targets.push({ kind: 'point', at: wall.a, mark: 'end', owner: wall.id })
    targets.push({ kind: 'point', at: wall.b, mark: 'end', owner: wall.id })
    const faces = straightFaces(wall)
    if (!faces) continue
    const length = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z)
    const d = { x: (wall.b.x - wall.a.x) / length, z: (wall.b.z - wall.a.z) / length }
    const reach = wallHalfThickness(wall) + out
    faces.forEach(([a, b], i) => {
      // Left face first (see straightFaces): away from the wall is the left normal there, the right one after.
      const n = i === 0 ? { x: d.z, z: -d.x } : { x: -d.z, z: d.x }
      const shift = (p: Vec2, along: number): Vec2 => ({ x: p.x + n.x * out + d.x * along, z: p.z + n.z * out + d.z * along })
      targets.push({ kind: 'line', a: shift(a, -reach), b: shift(b, reach), mark: 'face', owner: wall.id })
    })
  }
  return targets
}
