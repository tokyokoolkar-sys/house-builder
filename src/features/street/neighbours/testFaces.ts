// v53: what the tests of the neighbours' houses measure on their triangles.
import { cross, dot, sub, type Faces, type Vec } from './faces'

export type Triangle = readonly [Vec, Vec, Vec]

export const trianglesOf = ({ corners, count }: Faces): Triangle[] =>
  Array.from({ length: count }, (_, i) => [0, 1, 2].map((k) => corners.slice(i * 9 + k * 3, i * 9 + k * 3 + 3) as unknown as Vec) as unknown as Triangle)

const outOf = ([a, b, c]: Triangle): Vec => {
  const n = cross(sub(b, a), sub(c, a))
  const long = Math.hypot(...n)
  return [n[0] / long, n[1] / long, n[2] / long]
}

type Flat = [number, number][]
const areaOf = (path: Flat): number => path.reduce((sum, [x, y], i) => sum + x * path[(i + 1) % path.length][1] - path[(i + 1) % path.length][0] * y, 0) / 2

/** The area two flat triangles share. */
function shared(a: Flat, b: Flat): number {
  let path = areaOf(a) < 0 ? [...a].reverse() : a
  const by = areaOf(b) < 0 ? [...b].reverse() : b
  by.forEach(([x0, y0], i) => {
    const [x1, y1] = by[(i + 1) % 3]
    const side = ([x, y]: [number, number]) => (x1 - x0) * (y - y0) - (y1 - y0) * (x - x0)
    path = path.flatMap((p, k): Flat => {
      const q = path[(k + 1) % path.length]
      const [s, t] = [side(p), side(q)]
      const cut: [number, number] = [p[0] + ((q[0] - p[0]) * s) / (s - t), p[1] + ((q[1] - p[1]) * s) / (s - t)]
      return s >= 0 ? (t >= 0 ? [p] : [p, cut]) : t > 0 ? [cut] : []
    })
  })
  return path.length < 3 ? 0 : Math.abs(areaOf(path))
}

/** Pairs of triangles that face the same way in one plane and overlap: the picture would flicker between the two. */
export function flickers(triangles: readonly Triangle[], least = 1e-3): { at: Vec; with: Triangle; area: number }[] {
  const planes = new Map<string, { triangle: Triangle; out: Vec }[]>()
  for (const triangle of triangles) {
    const out = outOf(triangle)
    const key = [...out.map((v) => Math.round(v * 200) + 0), Math.round(dot(out, triangle[0]) * 500) + 0].join(' ')
    planes.set(key, [...(planes.get(key) ?? []), { triangle, out }])
  }
  const found: { at: Vec; with: Triangle; area: number }[] = []
  for (const plane of planes.values()) {
    const { out } = plane[0]
    const across = Math.abs(out[1]) > 0.9 ? cross(out, [1, 0, 0]) : cross(out, [0, 1, 0])
    const up = cross(out, across)
    const flat = plane.map(({ triangle }) => triangle.map((p) => [dot(p, across), dot(p, up)]) as Flat)
    for (let i = 0; i < flat.length; i += 1) for (let j = i + 1; j < flat.length; j += 1) {
      const area = shared(flat[i], flat[j])
      if (area > least) found.push({ at: plane[i].triangle[0], with: plane[j].triangle, area })
    }
  }
  return found
}

/** Triangles as plain numbers, nine each: a corner and the two edges from it. */
const flatten = (triangles: readonly Triangle[]): Float64Array => Float64Array.from(triangles.flatMap(([a, b, c]) => [...a, ...sub(b, a), ...sub(c, a)]))

/** How far along `way` from `from` the first triangle facing the looker is met, and the first facing away; Infinity for none. */
function met(flat: Float64Array, [ox, oy, oz]: Vec, [wx, wy, wz]: Vec): { facing: number; away: number } {
  let facing = Infinity
  let away = Infinity
  // a hundred million times in a test: plain numbers, nothing made
  for (let i = 0; i < flat.length; i += 9) {
    const ax = flat[i + 3]
    const ay = flat[i + 4]
    const az = flat[i + 5]
    const bx = flat[i + 6]
    const by = flat[i + 7]
    const bz = flat[i + 8]
    const px = wy * bz - wz * by
    const py = wz * bx - wx * bz
    const pz = wx * by - wy * bx
    const det = ax * px + ay * py + az * pz
    if (Math.abs(det) < 1e-12) continue
    const sx = ox - flat[i]
    const sy = oy - flat[i + 1]
    const sz = oz - flat[i + 2]
    // a hair over the edges of what faces the looker, or rounding lets a look through the seam of two faces
    const hair = det > 0 ? 1e-7 : 0
    const u = (sx * px + sy * py + sz * pz) / det
    if (u < -hair || u > 1 + hair) continue
    const qx = sy * az - sz * ay
    const qy = sz * ax - sx * az
    const qz = sx * ay - sy * ax
    const v = (wx * qx + wy * qy + wz * qz) / det
    if (v < -hair || u + v > 1 + hair) continue
    const t = (bx * qx + by * qy + bz * qz) / det
    if (t <= 0) continue
    if (det > 0) facing = Math.min(facing, t)
    else away = Math.min(away, t)
  }
  return { facing, away }
}

/** Looks at triangles: how far along `way` from `from` the first one facing the looker is met; Infinity for none. */
export function looker(triangles: readonly Triangle[]): (from: Vec, way: Vec) => number {
  const flat = flatten(triangles)
  return (from, way) => met(flat, from, way).facing
}

/** Whether a point is inside a closed body: straight up from there its first face is met from behind. */
export function insideOf(triangles: readonly Triangle[]): (at: Vec) => boolean {
  const flat = flatten(triangles)
  return (at) => {
    const { facing, away } = met(flat, at, [0, 1, 0])
    return away < facing
  }
}

/**
 * Where a house is seen into: from each eye to a spot in every `step`th triangle, the first face met must be turned to the
 * eye. A face turned away is not drawn, so what stands behind the house shows there. Every part counts alike, large or small.
 */
export function seenInto(triangles: readonly Triangle[], eyes: readonly Vec[], step: number, random: () => number): { eye: Vec; at: Vec }[] {
  const flat = flatten(triangles)
  const found: { eye: Vec; at: Vec }[] = []
  eyes.forEach((eye, e) => {
    for (let i = e % step; i < triangles.length; i += step) {
      const [a, b, c] = triangles[i]
      const [u, v] = [0.05 + random() * 0.4, 0.05 + random() * 0.4]
      const at = [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * u + (c[k] - a[k]) * v) as unknown as Vec
      const way = sub(at, eye)
      const { facing, away } = met(flat, eye, way)
      if (away < facing - 1e-5) found.push({ eye, at: [0, 1, 2].map((k) => eye[k] + way[k] * away) as unknown as Vec })
    }
  })
  return found
}
