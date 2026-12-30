// The numbers behind an arrow handle: where along its line the pointer is, and what value that asks for. Pure.

export interface Point3 {
  x: number
  y: number
  z: number
}

const dot = (a: Point3, b: Point3) => a.x * b.x + a.y * b.y + a.z * b.z

/**
 * How far along the line `point + t · direction` the pointer ray passes closest to it: t, in units
 * of `direction`. Null when the ray runs parallel to the line, so it cannot say.
 */
export function alongLine(rayOrigin: Point3, rayDirection: Point3, point: Point3, direction: Point3): number | null {
  const w = { x: point.x - rayOrigin.x, y: point.y - rayOrigin.y, z: point.z - rayOrigin.z }
  const a = dot(direction, direction)
  const b = dot(direction, rayDirection)
  const c = dot(rayDirection, rayDirection)
  const denominator = a * c - b * b
  if (Math.abs(denominator) < 1e-9 * a * c) return null
  return (b * dot(rayDirection, w) - c * dot(direction, w)) / denominator
}

export interface PointerRay {
  origin: Point3
  /** unit */
  direction: Point3
}

/** The sine of 30 degrees: an arrow nearer than that to the line of sight is pulled by how far the pointer goes (gripOn). */
const SLANT = 0.5
/** Under 6 degrees it shows as a dot, which points nowhere. */
const DOT = 0.1

/**
 * A press on an arrow: tells for each later ray how far along `direction` (unit) it has pulled, in metres; null when that
 * ray cannot say, and no grip at all on an arrow seen exactly from its end. The pull is the way along the arrow's line
 * under the pointer. v57: that way runs off to the far end within a few pixels where the arrow points at the eye, so
 * there the pull goes by the pointer's own way on the screen, the way the arrow points there, at the pace it has at 30
 * degrees. A dot is pulled as the arrows round it lie, seen from above: up is higher, and down is nearer.
 */
export function gripOn(press: PointerRay, at: Point3, direction: Point3, screenUp: Point3): ((ray: PointerRay) => number | null) | null {
  const pressed = alongLine(press.origin, press.direction, at, direction)
  if (pressed === null) return null
  const sight = press.direction
  const toward = dot(direction, sight)
  const across = { x: direction.x - toward * sight.x, y: direction.y - toward * sight.y, z: direction.z - toward * sight.z }
  const slant = Math.sqrt(dot(across, across))
  if (slant >= SLANT) {
    return (ray) => {
      const t = alongLine(ray.origin, ray.direction, at, direction)
      return t === null ? null : t - pressed
    }
  }
  const sign = Math.sign(Math.abs(direction.y) > Math.SQRT1_2 ? direction.y : toward)
  const [way, length] = slant < DOT ? [screenUp, sign] : [across, 1 / slant]
  // Where a ray meets the plane across the sight at the arrow, measured along that way.
  const measure = ({ origin, direction: ray }: PointerRay) => {
    const nearer = dot(ray, sight)
    if (nearer <= 0) return null
    const far = dot({ x: at.x - origin.x, y: at.y - origin.y, z: at.z - origin.z }, sight) / nearer
    return (dot(origin, way) + far * dot(ray, way)) * length
  }
  const from = measure(press)
  return (ray) => {
    const to = measure(ray)
    return to === null || from === null ? null : (to - from) / SLANT
  }
}

/** How an arrow's value moves: its range, and the step it snaps to with and without Shift. */
export interface ValueRule {
  min: number
  max: number
  /** the step a plain drag snaps to: 0.05 m, or 1° */
  step: number
  /** the step with Shift held: 0.01 m, or 0.1° */
  fineStep: number
}

/** The length steps of every arrow that measures metres (SPEC v7 Q5). */
export const METRE_STEPS = { step: 0.05, fineStep: 0.01 } as const
/** The steps of a pitch arrow, in degrees. */
export const DEGREE_STEPS = { step: 1, fineStep: 0.1 } as const

/** The value snapped to its step (or fine step), then held in its range; never -0, never 0.30000000000000004. */
export function snapValue(raw: number, { min, max, step, fineStep }: ValueRule, fine = false): number {
  const by = fine ? fineStep : step
  const snapped = Math.round(raw / by) * by
  return Number(Math.min(max, Math.max(min, snapped)).toFixed(6)) + 0
}
