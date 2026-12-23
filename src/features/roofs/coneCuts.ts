// v51 (SPEC v51 rule 15): what taller straight walls take out of a cone roof they meet, as rings on the plan: the walls
// themselves, the rooms they close (a tower's roof ends at the block it stands against, whichever side of the wall its
// tip is), and past a wall that closes none its eave there, as far as the wall runs. The roof over the low room stays.
import polygonClipping from 'polygon-clipping'
import { signedArea } from '../../core/geometry'
import { safeGrid } from '../../core/safeClip'
import type { Vec2, Wall } from '../../core/types'
import { faceToward } from '../../core/wallFaces'
import { facesOf } from '../walls/rooms'
import type { ConeForm } from './roofGeometry'

/** a cone with no more than this of its room left under it is drawn whole: it stands inside a room above, not beside one */
const LEFT = 0.01
/** m: a wall this little into the eave does not meet it */
const TOUCHES = 1e-3

/** How far the nearest point of a convex ring lies from p; 0 inside it. */
function distanceToRing(p: Vec2, ring: readonly Vec2[]): number {
  const way = Math.sign(signedArea(ring)) || 1
  let [inside, best] = [true, Infinity]
  ring.forEach((a, k) => {
    const b = ring[(k + 1) % ring.length]
    const d = { x: b.x - a.x, z: b.z - a.z }
    if (way * (d.x * (p.z - a.z) - d.z * (p.x - a.x)) < 0) inside = false
    const length = d.x * d.x + d.z * d.z
    const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.z - a.z) * d.z) / length))
    best = Math.min(best, Math.hypot(p.x - a.x - d.x * t, p.z - a.z - d.z * t))
  })
  return inside ? 0 : best
}

/** How high the cone stands where the wall comes nearest its tip; null when the wall does not meet it, or is curved. */
export function coneAtWall({ center, radius, base, height }: ConeForm, wall: Wall, footprint: readonly Vec2[]): number | null {
  if (wall.bulge !== 0) return null
  const near = distanceToRing(center, footprint)
  return near < radius - TOUCHES ? base + height * (1 - near / radius) : null
}

/** Past the face of a wall that closes no room, away from the tip, as far as it runs and out of the eave; none when the tip is in the wall. */
function pastWall({ center, radius }: ConeForm, wall: Wall): Vec2[][] {
  const { a, b } = wall
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  const left = { x: (b.z - a.z) / length, z: -(b.x - a.x) / length }
  const tip = (center.x - a.x) * left.x + (center.z - a.z) * left.z
  const out = tip > 0 ? { x: -left.x, z: -left.z } : left
  const face = -faceToward(wall, { x: -out.x, z: -out.z })
  if (-Math.abs(tip) >= face) return []
  const far = 2 * radius + 1
  const at = (p: Vec2, o: number): Vec2 => ({ x: p.x + out.x * o, z: p.z + out.z * o })
  return [[at(a, face), at(b, face), at(b, far), at(a, far)]]
}

/**
 * The rings: `met`, the taller walls that meet the cone (coneAtWall), as built in `rings`, among all the taller walls;
 * `room`, the radius of the round room under it. None when they would leave nothing over it.
 */
export function coneCuts(form: ConeForm, room: number, met: readonly Wall[], rings: readonly (readonly Vec2[])[], walls: readonly Wall[]): Vec2[][] {
  if (!met.length) return []
  const { center, radius, ring } = form
  const under = ring.map((p) => ({ x: center.x + ((p.x - center.x) * room) / radius, z: center.z + ((p.z - center.z) * room) / radius }))
  const rooms = facesOf(walls).filter((face) => face.walls.some(({ id }) => met.some((wall) => wall.id === id)))
  const closing = new Set(rooms.flatMap((face) => face.walls.map(({ id }) => id)))
  const past = met.filter((wall) => !closing.has(wall.id)).flatMap((wall) => pastWall(form, wall))
  const taken = [...rings.map((one) => [...one]), ...rooms.map((face) => face.polygon)]
  const { onGrid, back } = safeGrid([under, ...taken, ...past])
  const eaves = past.flatMap((strip) => polygonClipping.difference([onGrid(strip)], [onGrid(under)]).map(([outer]) => back(outer)))
  const left = polygonClipping.difference([onGrid(under)], ...taken.map((one) => [onGrid(one)])).map(([outer]) => Math.abs(signedArea(back(outer))))
  return left.reduce((sum, area) => sum + area, 0) > LEFT * Math.abs(signedArea(under)) ? [...taken, ...eaves] : []
}
