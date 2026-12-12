import { describe, expect, it } from 'vitest'
import { isSimplePolygon, pointInPolygon, signedArea } from '../../core/geometry'
import type { Vec2 } from '../../core/types'
import { inwardDistance, straightSkeleton, type SkeletonFace } from './skeleton'

const at = (x: number, z: number): Vec2 => ({ x, z })
const ring = (...points: [number, number][]) => points.map(([x, z]) => at(x, z))

const SHAPES: Record<string, Vec2[]> = {
  rectangle: ring([0, 0], [4, 0], [4, 3], [0, 3]),
  square: ring([0, 0], [4, 0], [4, 4], [0, 4]),
  L: ring([0, 0], [6, 0], [6, 2], [2, 2], [2, 6], [0, 6]),
  T: ring([0, 0], [6, 0], [6, 2], [4, 2], [4, 5], [2, 5], [2, 2], [0, 2]),
  U: ring([0, 0], [6, 0], [6, 5], [4, 5], [4, 2], [2, 2], [2, 5], [0, 5]),
  // Four reflex corners that run into each other's paths: split events meeting in the middle.
  cross: ring([2, 0], [4, 0], [4, 2], [6, 2], [6, 4], [4, 4], [4, 6], [2, 6], [2, 4], [0, 4], [0, 2], [2, 2]),
  // An uneven notch: a reflex corner that splits the outline into two parts that shrink on their own.
  notch: ring([0, 0], [9, 0], [9, 4], [5.5, 4], [4.7, 1.3], [3.6, 4], [0, 4]),
  // Two reflex corners whose splits land on the same edge.
  comb: ring([0, 0], [10, 0], [10, 4], [8, 4], [7, 1.5], [6, 4], [4, 4], [3, 1.8], [2, 4], [0, 4]),
  // Two wings joined by a bar: reflex corners in pairs, meeting head on.
  H: ring([0, 0], [2, 0], [2, 2], [4, 2], [4, 0], [6, 0], [6, 6], [4, 6], [4, 4], [2, 4], [2, 6], [0, 6]),
  nearParallel: ring([0, 0], [5, 0], [10, 0.01], [10, 3], [0, 3]),
  hexagon: Array.from({ length: 6 }, (_, i) => at(3 * Math.cos((i * Math.PI) / 3), 3 * Math.sin((i * Math.PI) / 3))),
  pentagon: ring([0, 0], [5, -0.5], [6.5, 2.5], [3, 5], [-0.8, 3]),
  slanted: ring([0, 0], [7, 1], [6, 4], [3.5, 2.5], [1, 5]),
}

const area = (polygon: readonly Vec2[]) => Math.abs(signedArea(polygon))
const seeded = () => {
  let seed = 11
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

/** Every rule a hip roof's faces must keep, checked on one polygon. */
function expectSound(polygon: Vec2[], faces: SkeletonFace[] | null) {
  expect(faces).not.toBeNull()
  const all = faces!
  expect(all.map((face) => face.edge)).toEqual(polygon.map((_, i) => i))
  for (const { edge, polygon: face } of all) {
    // Each face starts on its own edge, and none crosses itself.
    expect(face[0]).toEqual(polygon[edge])
    expect(face[1]).toEqual(polygon[(edge + 1) % polygon.length])
    expect(isSimplePolygon(face)).toBe(true)
    // Planar at the pitch: its height over a point is its distance in from the edge, never below the eave.
    for (const p of face) expect(inwardDistance(polygon, edge, p)).toBeGreaterThan(-1e-9)
  }
  // The faces tile the outline once: the areas add up, and every point inside is in exactly one face.
  expect(all.reduce((sum, face) => sum + area(face.polygon), 0)).toBeCloseTo(area(polygon), 6)
  const next = seeded()
  const xs = polygon.map((p) => p.x)
  const zs = polygon.map((p) => p.z)
  let inside = 0
  for (let i = 0; i < 400; i++) {
    const p = at(Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * next(), Math.min(...zs) + (Math.max(...zs) - Math.min(...zs)) * next())
    if (!pointInPolygon(p, polygon)) continue
    inside += 1
    expect(all.filter((face) => pointInPolygon(p, face.polygon)).length).toBe(1)
  }
  expect(inside).toBeGreaterThan(50)
  // Neighbouring faces meet at one height: where two faces share a point, both planes are as high there.
  for (const f of all) {
    for (const g of all) {
      if (f === g) continue
      for (const p of f.polygon) {
        if (!g.polygon.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1e-7)) continue
        expect(inwardDistance(polygon, f.edge, p)).toBeCloseTo(inwardDistance(polygon, g.edge, p), 6)
      }
    }
  }
  // No face reaches higher than the polygon allows: a point is no further in from its face's edge than from any edge.
  for (const { edge, polygon: face } of all) {
    for (const p of face) {
      const own = inwardDistance(polygon, edge, p)
      const nearestEdge = Math.min(...polygon.map((a, i) => segmentDistance(p, a, polygon[(i + 1) % polygon.length])))
      expect(own).toBeLessThanOrEqual(nearestEdge + 1e-6)
    }
  }
}

function segmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z]
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)))
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t))
}

describe('straightSkeleton', () => {
  it.each(Object.entries(SHAPES))('gives sound faces for a %s', (_name, polygon) => {
    expectSound(polygon, straightSkeleton(polygon))
  })

  it.each(Object.entries(SHAPES))('gives the same faces for a %s drawn clockwise', (_name, polygon) => {
    const reversed = [...polygon].reverse()
    expectSound(reversed, straightSkeleton(reversed))
  })

  it('splits a rectangle into a ridge and four hips', () => {
    const faces = straightSkeleton(SHAPES.rectangle)!
    // The long sides are trapezoids up to the ridge at 1.5 m in; the short ends are triangles.
    expect(faces.map((face) => face.polygon.length)).toEqual([4, 3, 4, 3])
    const ridge = faces[0].polygon.slice(2)
    expect(ridge.map((p) => p.z)).toEqual([1.5, 1.5].map((z) => expect.closeTo(z, 9)) as unknown as number[])
    expect(Math.abs(ridge[0].x - ridge[1].x)).toBeCloseTo(1, 9)
  })

  it('makes a pyramid of a square', () => {
    const faces = straightSkeleton(SHAPES.square)!
    for (const face of faces) {
      expect(face.polygon).toHaveLength(3)
      expect(face.polygon[2].x).toBeCloseTo(2, 9)
      expect(face.polygon[2].z).toBeCloseTo(2, 9)
    }
  })

  it('makes a regular hexagon six triangles meeting over its centre', () => {
    for (const face of straightSkeleton(SHAPES.hexagon)!) {
      expect(face.polygon).toHaveLength(3)
      expect(Math.hypot(face.polygon[2].x, face.polygon[2].z)).toBeLessThan(1e-6)
    }
  })

  it('reaches as high as a convex outline allows: each point at its distance from the nearest edge line', () => {
    for (const polygon of [SHAPES.pentagon, SHAPES.hexagon, SHAPES.rectangle]) {
      const faces = straightSkeleton(polygon)!
      const next = seeded()
      for (let i = 0; i < 100; i++) {
        const p = at(-1 + 8 * next(), -1 + 7 * next())
        const face = faces.find((f) => pointInPolygon(p, f.polygon))
        if (!face) continue
        const lowest = Math.min(...polygon.map((_, e) => inwardDistance(polygon, e, p)))
        expect(inwardDistance(polygon, face.edge, p)).toBeCloseTo(lowest, 9)
      }
    }
  })

  it('refuses what is not a polygon', () => {
    expect(straightSkeleton(ring([0, 0], [1, 0]))).toBeNull()
    expect(straightSkeleton(ring([0, 0], [1, 0], [2, 0]))).toBeNull()
    expect(straightSkeleton(ring([0, 0], [1, 0], [1, 0], [0, 1]))).toBeNull()
  })
})
