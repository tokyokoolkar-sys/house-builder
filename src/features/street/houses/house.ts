// v45 (SPEC v45 H1, H4, H5): one neighbour house from its spec and the room its lot leaves it. The house picks its size
// inside the room by its seed, stands at the room's front (z = +room.d/2) slid across by the seed, and reports the
// bounds of everything it drew, which is what the street keeps clear.
import { seededRandom } from '../../site/street'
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

export interface House {
  parts: Part[]
  bounds: HouseBounds
  /** whether the room was under the style's least size, so the compact house stands there */
  compact: boolean
}

/** a room under this either way gets no house */
export const ROOM_LEAST = 5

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
  const W = compact ? room.w : Math.min(room.w, r.range(size.w[0], size.w[1]))
  const D = compact ? room.d : Math.min(room.d, r.range(size.d[0], size.d[1]))
  const built = compact ? compactHouse(r, W, D, spec.style, spec.roof) : style.build(r, W, D, spec.roof, spec.variant)
  const dx = (r.range(-1, 1) * (room.w - W)) / 2
  const dz = room.d / 2 - D / 2
  const parts = built.list.map((part) => moved(part, dx, dz))
  return { parts, bounds: boundsOf(parts), compact }
}
