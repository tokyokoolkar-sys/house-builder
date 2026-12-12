// What the measure tool reads off a line between two points (SPEC v14 rule 12). Pure, tested.
import { formatMetres } from '../walls/label'
import type { MeasurePoint } from './measureStore'

/** Heights this close are one height: no "up" figure. */
const SAME_HEIGHT = 0.005

/** The distance across the plan, ignoring height. */
export function planDistance(a: MeasurePoint, b: MeasurePoint): number {
  return Math.hypot(b.x - a.x, b.z - a.z)
}

/** The line's length in space. */
export function measureLength(a: MeasurePoint, b: MeasurePoint): number {
  return Math.hypot(planDistance(a, b), b.y - a.y)
}

/** The line's label: its length, and when the ends differ in height, the plan distance across and the height up. */
export function measureLabel(a: MeasurePoint, b: MeasurePoint): string {
  const across = planDistance(a, b)
  const up = b.y - a.y
  const length = formatMetres(measureLength(a, b))
  if (Math.abs(up) <= SAME_HEIGHT) return length
  return length + ' · across ' + formatMetres(across) + ' · up ' + formatMetres(Math.abs(up))
}
