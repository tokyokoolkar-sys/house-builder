// v22 (SPEC v22 N2): a room's floor area, inside its walls' faces. A room runs along its walls' centre lines, so
// each edge is moved onto the face of its own wall (thickness and offset per wall, v12) before the area is taken.
import { distance, signedArea } from '../../core/geometry'
import type { Vec2, Wall } from '../../core/types'
import { wallSides } from '../../core/wallFaces'
import { closestAlong, pointAt, tangentAt } from '../walls/arc'

type FaceWall = Pick<Wall, 'a' | 'b' | 'bulge' | 'thickness' | 'offset'>

/** Below this, two edges in a row are taken as one line (a straight run through a junction). */
const PARALLEL = 1e-9

/** The wall a ring edge runs along: the one passing closest to its middle (curved walls are sampled, not exact). */
function wallUnder(p: Vec2, q: Vec2, walls: readonly FaceWall[]): { wall: FaceWall; along: number } | undefined {
  const middle = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 }
  let best: { wall: FaceWall; along: number; gap: number } | undefined
  for (const wall of walls) {
    const along = closestAlong(wall, middle)
    const gap = distance(pointAt(wall, along), middle)
    if (!best || gap < best.gap) best = { wall, along, gap }
  }
  return best
}

/**
 * How far the face on the ring's side of edge p→q lies from the centre line. A ring traced by the room finder has its
 * face on the right of each edge, as (-dz, dx) points (inside for a room, outside for the outer boundary); that is the
 * wall's right face where the edge runs a→b and its left face where it runs back.
 */
function faceDistance(p: Vec2, q: Vec2, walls: readonly FaceWall[]): number {
  const under = wallUnder(p, q, walls)
  if (!under) return 0
  const tangent = tangentAt(under.wall, under.along)
  const forward = tangent.x * (q.x - p.x) + tangent.z * (q.z - p.z) > 0
  const sides = wallSides(under.wall)
  return forward ? sides.right : sides.left
}

/**
 * The ring with each edge moved off its wall's centre line onto that wall's face, toward the ring's side (see
 * faceDistance), and each corner where two moved edges meet. Where two edges in one line sit on walls of two
 * thicknesses, the step between their faces is kept as two corners.
 */
export function faceRing(ring: readonly Vec2[], walls: readonly FaceWall[]): Vec2[] {
  const count = ring.length
  if (count < 3) return ring.map((p) => ({ ...p }))
  const lines = ring.map((p, i) => {
    const q = ring[(i + 1) % count]
    const length = distance(p, q) || 1
    const u = { x: (q.x - p.x) / length, z: (q.z - p.z) / length }
    const d = faceDistance(p, q, walls)
    const shift = { x: -u.z * d, z: u.x * d }
    return { p: { x: p.x + shift.x, z: p.z + shift.z }, q: { x: q.x + shift.x, z: q.z + shift.z }, u }
  })
  const out: Vec2[] = []
  lines.forEach((line, i) => {
    const before = lines[(i - 1 + count) % count]
    const cross = before.u.x * line.u.z - before.u.z * line.u.x
    if (Math.abs(cross) <= PARALLEL) {
      out.push(before.q)
      if (distance(before.q, line.p) > 1e-9) out.push(line.p)
      return
    }
    // before.p + s * before.u meets line.p + t * line.u.
    const dx = line.p.x - before.p.x
    const dz = line.p.z - before.p.z
    const s = (dx * line.u.z - dz * line.u.x) / cross
    out.push({ x: before.p.x + before.u.x * s, z: before.p.z + before.u.z * s })
  })
  return out
}

/**
 * The floor area inside the room's wall faces, square metres. `walls` are the room's own walls (Room.wallIds); a
 * room whose walls are so thick that nothing is left inside has 0.
 */
export function roomArea(room: { polygon: readonly Vec2[] }, walls: readonly FaceWall[]): number {
  return Math.max(0, signedArea(faceRing(room.polygon, walls)))
}

/** The area as the plan shows it: one decimal, square metres. */
export const areaText = (area: number): string => `${(Math.round(area * 10) / 10).toFixed(1)} m²`
