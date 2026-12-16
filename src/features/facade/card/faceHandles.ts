// v36 (SPEC v36 rule 11): what the face handles do, apart from drawing them: which handles a pattern has and the
// change a drag of each makes, and the driver a click on the face places. Pure.
import { patternLimits } from '../../../core/facadePattern'
import type { FacadeDriver, FacadePattern, Vec2 } from '../../../core/types'
import { withBandEdge, withDriver, type PatternBand, type PatternChange } from '../facadeEdit'

/** Two clicks of a curve closer than this are one point (a double click's two clicks). */
const SAME_POINT = 0.01

export interface HandleSpec {
  name: string
  /** face metres */
  x: number
  y: number
  label: string
  /** the pattern a drag to (x, y) makes from the pattern as it was pressed */
  drag: (point: { x: number; y: number }) => PatternChange
}

/** The handles of a pattern: its points, its curves' vertices and its band's four edges (at their middles). */
export function handleSpecs(pattern: FacadePattern): HandleSpec[] {
  const specs: HandleSpec[] = []
  pattern.rules.forEach((rule, i) => {
    const driver = rule.driver
    if (driver.kind === 'point') {
      specs.push({ name: `point:${i}`, x: driver.x, y: driver.y, label: 'Move facade point', drag: (p) => withDriver(i, { ...driver, x: p.x, y: p.y }) })
    }
    if (driver.kind === 'curve') {
      driver.points.forEach((q, k) => {
        const points = (p: { x: number; y: number }) => driver.points.map((old, j) => (j === k ? { x: p.x, z: p.y } : old))
        specs.push({ name: `curve:${i}:${k}`, x: q.x, y: q.z, label: 'Move facade curve point', drag: (p) => withDriver(i, { ...driver, points: points(p) }) })
      })
    }
  })
  const band = pattern.band
  if (band) {
    const midX = (band.x0 + band.x1) / 2
    const midY = (band.y0 + band.y1) / 2
    const edge = (key: keyof PatternBand, x: number, y: number, along: 'x' | 'y'): HandleSpec => ({
      name: `band:${key}`,
      x,
      y,
      label: 'Move facade band',
      drag: (p) => withBandEdge(key, p[along]),
    })
    specs.push(edge('x0', band.x0, midY, 'x'), edge('x1', band.x1, midY, 'x'), edge('y0', midX, band.y0, 'y'), edge('y1', midX, band.y1, 'y'))
  }
  return specs
}

/** What a drag of a handle to `point` shows while held: its change pulled through the limits its commit is (editPattern). */
export const dragPreview = (spec: HandleSpec, point: { x: number; y: number }, stored: FacadePattern): FacadePattern =>
  patternLimits(spec.drag(point)(structuredClone(stored)))

/** The driver a click on the face places, for the rule being placed; null when that rule is not a point or curve. */
export function placedDriver(driver: FacadeDriver, kind: 'point' | 'curve', at: { x: number; y: number } | null, curve: Vec2[]): FacadeDriver | null {
  if (kind === 'point' && driver.kind === 'point' && at) return { ...driver, x: at.x, y: at.y }
  if (kind === 'curve' && driver.kind === 'curve') {
    const points = curvePoints(curve)
    return points.length >= 2 ? { ...driver, points } : null
  }
  return null
}

/** A curve's clicked points with repeats dropped (the two clicks of the double click that ends it). */
export function curvePoints(points: readonly Vec2[]): Vec2[] {
  return points.filter((p, i) => i === 0 || Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) > SAME_POINT)
}
