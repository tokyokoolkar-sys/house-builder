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
