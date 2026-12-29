// v16: a part standing on a convex outline (OpeningPart.outline) as triangles: flat in the opening's own frame, or
// laid along a curved wall by `place`, cut at the wall's stations so it bends as the wall pieces beside it do.
import type { BentPart } from './bentOpening'
import type { OpeningPart } from './openingModel'

type Vec3 = [number, number, number]
type Point2 = [number, number]

/**
 * v57: how the texture is laid on a face `wide` and `tall`, from its place across and up: its grain (drawn along u) along the longer
 * side, as on a box (metricUVs), so that it runs up a leaf under an arch or in a curved wall too. Glass keeps its pattern upright.
 */
export const alongLonger = (material: OpeningPart['material'], wide: number, tall: number) =>
  ([across, up]: Point2): Point2 => (material !== 'glass' && tall > wide ? [up, across] : [across, up])

/** The part of the outline between two x's. */
function between(outline: readonly Point2[], from: number, to: number): Point2[] {
  const clip = (points: readonly Point2[], keep: (x: number) => number) => {
    const kept: Point2[] = []
    points.forEach((p, i) => {
      const q = points[(i + 1) % points.length]
      const [dp, dq] = [keep(p[0]), keep(q[0])]
      if (dp >= 0) kept.push(p)
      if ((dp >= 0) !== (dq >= 0)) {
        const t = dp / (dp - dq)
        kept.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
      }
    })
    return kept
  }
  return clip(clip(outline, (x) => x - from), (x) => to - x)
}

/**
 * The part's triangles. `place` takes a point of the opening's own frame (x along, y up, z across towards the
 * wall's right face) to where it is drawn, and `cuts` are the x's it is cut across at; left out, the opening's own frame.
 * Normals are each triangle's own; texture coordinates are in metres.
 */
export function profileMesh(part: OpeningPart, place: (x: number, y: number, z: number) => Vec3 = (x, y, z) => [x, y, z], cuts: readonly number[] = []): BentPart {
  const outline = part.outline ?? []
  const out: BentPart = { material: part.material, positions: [], normals: [], uvs: [], indices: [], castShadow: part.castShadow }
  const [z0, z1] = [part.position[2] - part.size[2] / 2, part.position[2] + part.size[2] / 2]
  const triangle = (corners: [Vec3, Vec3, Vec3], uvs: [Point2, Point2, Point2]) => {
    const [a, b, c] = corners.map(([x, y, z]) => place(x, y, z))
    const u: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const n: Vec3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const length = Math.hypot(...n)
    if (length < 1e-14) return
    const base = out.positions.length / 3
    for (const [i, p] of [a, b, c].entries()) {
      out.positions.push(...p)
      out.normals.push(n[0] / length, n[1] / length, n[2] / length)
      out.uvs.push(...uvs[i])
    }
    out.indices.push(base, base + 1, base + 2)
  }

  // The two faces, cut into strips at the stations: the outline is counter-clockwise seen from +z.
  const lay = alongLonger(part.material, part.size[0], part.size[1])
  const xs = outline.map(([x]) => x)
  const inside = [...cuts].filter((x) => x > Math.min(...xs) + 1e-9 && x < Math.max(...xs) - 1e-9).sort((p, q) => p - q)
  const edges = [Math.min(...xs), ...inside, Math.max(...xs)]
  for (let i = 0; i + 1 < edges.length; i++) {
    const strip = inside.length ? between(outline, edges[i], edges[i + 1]) : [...outline]
    for (let j = 1; j + 1 < strip.length; j++) {
      const [p, q, r] = [strip[0], strip[j], strip[j + 1]]
      const [up, uq, ur] = [lay(p), lay(q), lay(r)]
      triangle([[...p, z1], [...q, z1], [...r, z1]], [up, uq, ur])
      triangle([[...p, z0], [...r, z0], [...q, z0]], [up, ur, uq])
    }
  }
  // The sides, each edge cut where it crosses a station.
  const laySide = alongLonger(part.material, part.size[2], part.size[1])
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length]
    const ts = [0, 1, ...inside.filter((x) => (x - p[0]) * (x - q[0]) < 0).map((x) => (x - p[0]) / (q[0] - p[0]))].sort((a, b) => a - b)
    const across = Math.abs(q[0] - p[0]) >= Math.abs(q[1] - p[1])
    for (let k = 0; k + 1 < ts.length; k++) {
      const at = (t: number): Point2 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
      const [a, b] = [at(ts[k]), at(ts[k + 1])]
      const uv = ([x, y]: Point2, z: number): Point2 => (across ? [x, z] : laySide([z, y]))
      triangle([[...a, z0], [...b, z0], [...b, z1]], [uv(a, z0), uv(b, z0), uv(b, z1)])
      triangle([[...a, z0], [...b, z1], [...a, z1]], [uv(a, z0), uv(b, z1), uv(a, z1)])
    }
  })
  return out
}
