// v42 (SPEC v42 rules F2, F6): a free wall end reaches half its wall's thickness past its point, so an edge of a part
// drawn through that point has to reach the end's face too, as an edge along a wall reaches its side face. Pure.
import { wallSides, wallThickness } from '../../core/wallFaces'
import type { HouseDoc, Vec2, Wall } from '../../core/types'
import { arcLength, tangentAt } from './arc'
import { freeAtTop } from './joins'

/** a wall's end this close to an edge's line is on it */
const AT_END = 0.01
/**
 * a wall whose line turns from the edge's by less than this (its sine, as slab.ts's ALONG_TURN) runs along it: the
 * edge reaches its side face instead
 */
const ALONG_SIN = 0.05

/** A wall's end that meets no other wall at its top: its point, and the direction from it into the wall's body. */
export interface FreeEnd {
  wall: Wall
  at: Vec2
  into: Vec2
}

/**
 * The ends of these walls that are free at their tops (freeAtTop: as the walls are drawn, judged among every wall of
 * the house at that height), each with its wall and the direction into the wall's body.
 */
export function freeEnds(doc: HouseDoc, walls: readonly Wall[]): FreeEnd[] {
  const free = freeAtTop(doc)
  return walls.flatMap((wall) => {
    const length = arcLength(wall)
    if (length === 0) return []
    return ([0, 1] as const).flatMap((end) => {
      if (!free.get(wall.id)?.[end]) return []
      // Along the wall's tangent at that end (a curved wall's end face is square to its arc there).
      const tangent = tangentAt(wall, end === 0 ? 0 : length)
      const into = end === 0 ? tangent : { x: -tangent.x, z: -tangent.z }
      return [{ wall, at: end === 0 ? wall.a : wall.b, into }]
    })
  })
}

/**
 * How far past the line of edge a–b the end face of a free wall end on that edge lies, out of the part (`outward`, any
 * length), or 0: an end at a corner or part way along, on the edge's line between a and b. Walls running along the
 * edge are left out, and so are walls running away from the part (their body lies outside it, past the edge, and the
 * edge has nothing of theirs to cover). The end face is half the wall's thickness past its point, from its left face
 * to its right; at most its thickness counts.
 */
export function freeEndReach(ends: readonly FreeEnd[], a: Vec2, b: Vec2, outward: Vec2): number {
  const size = Math.hypot(outward.x, outward.z)
  const edge = Math.hypot(b.x - a.x, b.z - a.z)
  if (size === 0 || edge === 0) return 0
  const n = { x: outward.x / size, z: outward.z / size }
  const along = { x: (b.x - a.x) / edge, z: (b.z - a.z) / edge }
  let reach = 0
  for (const { wall, at, into } of ends) {
    const thickness = wallThickness(wall)
    const offLine = Math.abs((at.x - a.x) * along.z - (at.z - a.z) * along.x)
    const t = (at.x - a.x) * along.x + (at.z - a.z) * along.z
    if (offLine > AT_END || t < -AT_END || t > edge + AT_END) continue
    if (Math.abs(into.x * along.z - into.z * along.x) <= ALONG_SIN) continue
    if (into.x * n.x + into.z * n.z >= 0) continue
    const sides = wallSides(wall)
    // The wall's direction away from its body is -into; its left normal (as walls/arc.ts) for a→b is (u.z, -u.x).
    const way = at === wall.a ? into : { x: -into.x, z: -into.z }
    const left = { x: way.z, z: -way.x }
    const face = { x: at.x - into.x * (thickness / 2), z: at.z - into.z * (thickness / 2) }
    for (const side of [sides.left, -sides.right]) {
      const corner = { x: face.x + left.x * side, z: face.z + left.z * side }
      reach = Math.max(reach, Math.min(thickness, (corner.x - a.x) * n.x + (corner.z - a.z) * n.z))
    }
  }
  return reach
}
