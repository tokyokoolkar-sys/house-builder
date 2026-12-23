// v51 (SPEC v51 rule 15): what taller straight walls take out of a cone roof they meet, as rings on the plan: the walls
// themselves, the rooms they close (a tower's roof ends at the block it stands against, whichever side of the wall its
// tip is), and past a wall that closes none its eave there, as far as the wall runs. The roof over the low room stays.
import polygonClipping from 'polygon-clipping'
import { pointInPolygon, signedArea } from '../../core/geometry'
import { byList } from '../../core/byList'
import { clipped } from '../../core/safeClip'
import type { Vec2, Wall } from '../../core/types'
import { faceToward } from '../../core/wallFaces'
import { warnOnce } from '../../core/warnOnce'
import { facesOf, type Face } from '../walls/rooms'
import type { ConeForm } from './roofGeometry'

/** no more than this of the round room under it is nothing: the cone stands inside a room above, not beside one */
const LEFT = 0.01
/** m: a wall this little into the eave does not meet it: a cut that shallow has no width between the eave's points */
const TOUCHES = 0.01

/** How far the nearest point of a ring lies from p; 0 inside it. */
function distanceToRing(p: Vec2, ring: readonly Vec2[]): number {
  if (pointInPolygon(p, ring)) return 0
  let best = Infinity
  ring.forEach((a, k) => {
    const b = ring[(k + 1) % ring.length]
    const d = { x: b.x - a.x, z: b.z - a.z }
    const length = d.x * d.x + d.z * d.z
    const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.z - a.z) * d.z) / length))
    best = Math.min(best, Math.hypot(p.x - a.x - d.x * t, p.z - a.z - d.z * t))
  })
  return best
}

/** The highest the cone stands over a room: nearest its tip; below its eave where it does not reach the room. */
export const coneOver = ({ center, radius, base, height }: ConeForm, room: readonly Vec2[]): number => base + height * (1 - distanceToRing(center, room) / radius)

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

/** The rooms a level's walls close, for all its cones and every read of them while the walls stay as they are. */
const roomsOf = byList(facesOf)

/**
 * The rings: `met`, the taller walls that meet the cone (coneAtWall), among all the taller `walls`; `built` gives walls'
 * footprints as built; `room`, the radius of the round room under it. Where the rooms above would leave nothing over that
 * room, the one holding most of it is the one the cone stands in (a terrace beside a block): it takes nothing, nor do the
 * walls that close it alone. None when there is still nothing left. Over a room `covers` says the cone covers, it stays:
 * only the walls that rise past it go through.
 */
export function coneCuts(
  form: ConeForm,
  room: number,
  met: readonly Wall[],
  built: (of: readonly Wall[]) => Vec2[][],
  walls: readonly Wall[],
  covers: (room: readonly Vec2[], by: readonly Wall[]) => boolean,
): Vec2[][] {
  if (!met.length) return []
  const { center, radius, ring } = form
  const under = ring.map((p) => ({ x: center.x + ((p.x - center.x) * room) / radius, z: center.z + ((p.z - center.z) * room) / radius }))
  const closes = (face: Face, wall: Wall) => face.walls.some(({ id }) => id === wall.id)
  const all = roomsOf(walls).filter((face) => met.some((wall) => closes(face, wall)))
  const rooms = all.filter((face) => !covers(face.polygon, walls.filter((wall) => closes(face, wall))))
  const alone = met.filter((wall) => !rooms.some((face) => closes(face, wall)))
  const past = alone.filter((wall) => !all.some((face) => closes(face, wall))).flatMap((wall) => pastWall(form, wall))
  const footprints = new Map(met.map((wall) => [wall, built([wall])]))
  try {
    return clipped([under, ...[...footprints.values()].flat(), ...rooms.map((face) => face.polygon), ...past], undefined, ({ onGrid, back }) => {
      /** How much of the round room is left without `rings`. */
      const leftBy = (rings: readonly Vec2[][]) =>
        rings.length ? polygonClipping.difference([onGrid(under)], ...rings.map((one) => [onGrid(one)])).reduce((sum, [outer]) => sum + Math.abs(signedArea(back(outer))), 0) : Infinity
      const nothing = LEFT * Math.abs(signedArea(under))
      const takenBy = (by: readonly Face[]) => [...met.filter((wall) => alone.includes(wall) || by.some((face) => closes(face, wall))).flatMap((wall) => footprints.get(wall)!), ...by.map((face) => face.polygon)]
      let taken = takenBy(rooms)
      if (leftBy(taken) <= nothing) {
        const around = rooms.map((face) => ({ face, left: leftBy([face.polygon]) })).sort((a, b) => a.left - b.left)[0]?.face
        taken = takenBy(rooms.filter((face) => face !== around))
        if (leftBy(taken) <= nothing) return []
      }
      const eaves = past.flatMap((strip) => polygonClipping.difference([onGrid(strip)], [onGrid(under)]).map(([outer]) => back(outer)))
      return [...taken, ...eaves]
    })
  } catch (error) {
    // The clipper gave up on every grid: the cone whole, never a blank app.
    warnOnce('A cone roof could not be cut at the walls it meets; it is drawn whole.', error)
    return []
  }
}
