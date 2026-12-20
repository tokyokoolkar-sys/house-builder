// v45 (SPEC v45 H1, H4, H5): one neighbour house from its spec and the room its lot leaves it. The house picks its size
// inside the room by its seed, stands at the room's front (z = +room.d/2) slid across by the seed, and reports the
// bounds of everything it drew, which is what the street keeps clear.
import { seededRandom } from '../../../core/random'
import { randomTools, type Part, type Point } from './parts'
import { compactHouse, HOUSE_STYLES, type HouseStyle, type RoofFamily } from './styles'

export interface HouseSpec {
  style: HouseStyle
  roof: RoofFamily
  variant: string
  seed: number
}

/** the rectangle a lot leaves its house: `w` across the frontage, `d` back from the front */
export interface Room {
  w: number
  d: number
}

export interface HouseBounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  top: number
}

/** where a driveway meets the house, in the room's frame: across x0..x1, ending at z = front */
export interface Drive {
  x0: number
  x1: number
  front: number
}

export interface House {
  parts: Part[]
  bounds: HouseBounds
  drive: Drive
  /** whether the room was under the style's least size, so the compact house stands there */
  compact: boolean
}

/** a room under this either way gets no house */
export const ROOM_LEAST = 5
/** the compact house's footprint is held to this either way (rule H4) */
export const COMPACT_MAX = 10
/** a driveway's width */
export const DRIVE_WIDTH = 3

/** Every point a part reaches (a slab's top face included). */
export function partPoints(part: Part): Point[] {
  if (part.type === 'box') {
    const [a, b] = [part.min, part.max]
    return [a, b]
  }
  if (part.type === 'poly') return [...part.points]
  return [...part.points, ...part.points.map(([x, y, z]): Point => [x, y + part.thickness, z])]
}

export function boundsOf(parts: readonly Part[]): HouseBounds {
  const b = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, top: -Infinity }
  for (const part of parts) {
    for (const [x, y, z] of partPoints(part)) {
      b.minX = Math.min(b.minX, x)
      b.maxX = Math.max(b.maxX, x)
      b.minZ = Math.min(b.minZ, z)
      b.maxZ = Math.max(b.maxZ, z)
      b.top = Math.max(b.top, y)
    }
  }
  return b
}

function moved(part: Part, dx: number, dz: number): Part {
  const shift = ([x, y, z]: Point): Point => [x + dx, y, z + dz]
  if (part.type === 'box') return { ...part, min: shift(part.min), max: shift(part.max) }
  return { ...part, points: part.points.map(shift) }
}

/**
 * The house for `spec` in `room` (rule H1), in the room's frame: centred across it, its front edge at z = +room.d/2.
 * Null when the room is under ROOM_LEAST either way. A roof or variant the style lacks throws (rule H5).
 */
export function generateHouse(spec: HouseSpec, room: Room): House | null {
  const style = HOUSE_STYLES[spec.style]
  if (!style.roofs.includes(spec.roof)) throw new Error(`${style.label} has no ${spec.roof} roof`)
  if (!style.variants.includes(spec.variant)) throw new Error(`${style.label} has no ${spec.variant} variant`)
  if (room.w < ROOM_LEAST - 1e-9 || room.d < ROOM_LEAST - 1e-9) return null
  const r = randomTools(seededRandom(spec.seed))
  const compact = room.w < style.least.w - 1e-9 || room.d < style.least.d - 1e-9
  const size = style.size(spec.variant)
  const W = compact ? Math.min(room.w, COMPACT_MAX) : Math.min(room.w, r.range(size.w[0], size.w[1]))
  const D = compact ? Math.min(room.d, COMPACT_MAX) : Math.min(room.d, r.range(size.d[0], size.d[1]))
  const built = compact ? compactHouse(r, W, D, spec.style, spec.roof) : style.build(r, W, D, spec.roof, spec.variant)
  const dx = (r.range(-1, 1) * (room.w - W)) / 2
  const dz = room.d / 2 - D / 2
  const parts = built.list.map((part) => moved(part, dx, dz))
  const carport = built.carport && { x0: built.carport.x0 + dx, x1: built.carport.x1 + dx, back: built.carport.back + dz }
  return { parts, bounds: boundsOf(parts), drive: driveOf(parts, carport, r.chance(0.5), room), compact }
}

/** a part reaching lower than this stands in a driveway's way; eaves and a carport's roof are over it */
export const DRIVE_HEADROOM = 2.2

/**
 * Where a driveway meets the house (rule H1): under the carport to its back when there is one; else 3 m at the left
 * or right end of the massing's footprint (held to the room), ending at the frontmost part of any kind reaching lower
 * than DRIVE_HEADROOM over it (a wall, a breeze screen, a planter).
 */
function driveOf(parts: readonly Part[], carport: { x0: number; x1: number; back: number } | null, left: boolean, room: Room): Drive {
  if (carport) {
    // 3 m, centred between the carport's post and the wall (rule A6)
    const mid = (carport.x0 + carport.x1) / 2
    return { x0: mid - DRIVE_WIDTH / 2, x1: mid + DRIVE_WIDTH / 2, front: carport.back }
  }
  const massing = boundsOf(parts.filter((part) => part.kind === 'massing'))
  const width = Math.min(DRIVE_WIDTH, room.w)
  const x0 = Math.max(-room.w / 2, Math.min(left ? massing.minX : massing.maxX - width, room.w / 2 - width))
  const x1 = x0 + width
  let front = -Infinity
  for (const part of parts) {
    if (Math.min(...partPoints(part).map((p) => p[1])) >= DRIVE_HEADROOM) continue
    const xs = partPoints(part).map((p) => p[0])
    if (Math.max(...xs) <= x0 + 1e-9 || Math.min(...xs) >= x1 - 1e-9) continue
    front = Math.max(front, ...partPoints(part).map((p) => p[2]))
  }
  return { x0, x1, front: Number.isFinite(front) ? front : room.d / 2 }
}
