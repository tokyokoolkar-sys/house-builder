// v53: triangles as the neighbours' houses are made of: corners, a paint, and for a pane of glass the room behind it.
// They become meshes in neighbourGeometry.ts. Plain numbers, so the tests can count and measure them.
import { PAINTS, type Paint } from './paints'

export type Vec = readonly [number, number, number]

export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const mix = (a: Vec, b: Vec, k: number): Vec => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]

/** a pane no light is ever lit behind */
export const NO_ROOM = -1

export class Faces {
  /** nine numbers a triangle, its corners counter-clockwise seen from outside */
  readonly corners: number[] = []
  /** one a triangle: where its paint stands in PAINTS */
  readonly paints: number[] = []
  /** one a triangle */
  readonly rooms: number[] = []

  get count(): number {
    return this.paints.length
  }

  /** One triangle; one with no area is left out. */
  tri(a: Vec, b: Vec, c: Vec, paint: Paint, room = NO_ROOM): void {
    if (Math.hypot(...cross(sub(b, a), sub(c, a))) < 1e-9) return
    this.corners.push(...a, ...b, ...c)
    this.paints.push(PAINTS.indexOf(paint))
    this.rooms.push(room)
  }

  /** A flat four-sided face seen from the side `out` points to. */
  quad(a: Vec, b: Vec, c: Vec, d: Vec, paint: Paint, out: Vec, room = NO_ROOM): void {
    const n = cross(sub(b, a), sub(c, a))
    const facing = Math.hypot(...n) < 1e-9 ? cross(sub(c, a), sub(d, a)) : n
    if (dot(facing, out) < 0) {
      this.tri(a, c, b, paint, room)
      this.tri(a, d, c, paint, room)
    } else {
      this.tri(a, b, c, paint, room)
      this.tri(a, c, d, paint, room)
    }
  }

  /** The box round everything; null for nothing. */
  bounds(): { min: Vec; max: Vec } | null {
    if (this.count === 0) return null
    const min: [number, number, number] = [Infinity, Infinity, Infinity]
    const max: [number, number, number] = [-Infinity, -Infinity, -Infinity]
    this.corners.forEach((value, i) => {
      min[i % 3] = Math.min(min[i % 3], value)
      max[i % 3] = Math.max(max[i % 3], value)
    })
    return { min, max }
  }
}
