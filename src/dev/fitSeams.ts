// v43 (SPEC v43 phase 3, J1): seams. Where two upright faces meet, a line shows when one stands a little proud of the
// other (an offset), when the two overlap in one plane (flicker), or when one paint's pattern starts again (a break).
// This reads the upright triangles drawn, with each one's texture place, and finds all three.

import polygonClipping from 'polygon-clipping'
import type { FitWall } from './fitCheck'
import type { RunBreak } from '../features/finishes/uv'

/** v43 (J1): one part's upright faces as the seam check reads them. */
export interface FitFace {
  key: string
  /** the paint as the look draws it (faces of one paint compare patterns) */
  paint: string
  /** triangle corners, x, y, z, nine numbers a triangle */
  triangles: ArrayLike<number>
  /** each corner's place in the texture, in tiles (u, v; six numbers a triangle); null where nothing is patterned */
  texture: ArrayLike<number> | null
  /** v43: drawn see-through (glass): it hides nothing behind it */
  seeThrough?: boolean
}

export interface FitSeam {
  /** `proud`: faces facing one way, 0.5 mm to 1 cm apart where they meet or overlap; `flicker`: overlapping under 0.5 mm
   * apart; `pattern`: one paint's texture placed differently on either side of where two faces meet */
  kind: 'proud' | 'flicker' | 'pattern'
  /** found between tops (floors meeting floors), not upright faces */
  top: boolean
  a: string
  b: string
  /** metres apart (proud, flicker), or how far the pattern is out (pattern, the most found) */
  by: number
  at: { x: number; y: number; z: number }
}

/** The tolerances (SPEC v43 J1). */
export const SEAM = {
  /** planes closer than this, overlapping, flicker */
  FLICKER: 0.0005,
  /** planes further apart than this are a real step, not a seam */
  PROUD: 0.01,
  /** tops further apart than this are a step by design (a finish patch stands a centimetre on its room's floor) */
  STEP: 0.0075,
  /** a face whose normal is within 2.6° of straight up is a top, as the fit check's flats */
  FLAT: Math.cos((2.6 * Math.PI) / 180),
  /** faces within 5° of each other face one way */
  FACING: Math.cos((5 * Math.PI) / 180),
  /** faces meeting at less than a real corner (W2's 45°) carry one pattern on */
  CORNER: Math.cos((45 * Math.PI) / 180),
  /** an edge this close to a face (in its plane) meets it */
  TOUCH: 0.001,
  /** a pattern out by more than this is a break */
  PATTERN: 0.001,
  /** v43 (J2): a break this close in plan to where a closed run starts again is that run's one */
  BREAK: 0.01,
  /** ...facing the run's way within 10° */
  CURVE_FACING: Math.cos((10 * Math.PI) / 180),
  /** a face this far inside a wall's body is hidden by it */
  HIDDEN: 0.0005,
  /** an overlap must reach this far each way */
  OVERLAP: 0.001,
  /** the plan grid faces are bucketed on */
  CELL: 1,
  /**
   * v43 (rule f): the tightest curve read as leaving a face, metres of radius. Between two parts one of which is curved,
   * a gap `g` whose faces are turned from each other, where the two touch within √(2·g·BEND) of it in plan, is the curve
   * leaving the other face, not a step standing off it (see fitSeams).
   */
  BEND: 5,
  /** v43 (rule f): a part is curved where it has upright faces turned from each other by more than nothing and this little */
  CURVE: Math.cos((10 * Math.PI) / 180),
  /**
   * v43 (rule f): a face is a chord of a curve, standing inside it by its sag, only where that sag is under this: arc.ts
   * cuts a wall's or a floor's curve at most 10 cm and 3° a piece (a sag under 0.7 mm). Wider faces turned a little (a
   * roof's two faces a degree apart) are no curve's, and a railing's own chords (railSteps, up to 5 mm off) show.
   */
  CHORD_SAG: 0.001,
} as const

type V3 = [number, number, number]

interface Tri {
  part: number
  /** the face it was given in (its paint) */
  face: number
  /** this triangle's plane among its part's (a curve's pieces each have one) */
  plane: string
  p: [V3, V3, V3]
  /** unit normal: horizontal for an upright face, straight up for a top */
  n: V3
  /** the plane's two axes: across an upright face (-n.z, 0, n.x) and up; x and z for a top */
  t: V3
  w: V3
  /** a top, not an upright face */
  flat: boolean
  d: number
  tex: [[number, number], [number, number], [number, number]] | null
  /** metres a tile covers along u and v here */
  tile: [number, number]
  box: [number, number, number, number]
  /** the triangle's edges that are its plane's outline (not shared with another triangle of the same plane) */
  outline: [V3, V3][]
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const crossV = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const len = (a: V3) => Math.hypot(a[0], a[1], a[2])
const lerp = (a: V3, b: V3, s: number): V3 => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s]

/** A point's place on the face's plane, along its two axes (across and up for an upright face, x and z for a top). */
const on = (tri: Tri, q: V3): [number, number] => [dot(q, tri.t), dot(q, tri.w)]

/** Barycentric weights of a plane point (s, y) in a triangle given by its corners' (s, y). */
function weights(q: [number, number], a: [number, number], b: [number, number], c: [number, number]): V3 | null {
  const det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
  if (Math.abs(det) < 1e-14) return null
  const w1 = ((q[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (q[1] - a[1])) / det
  const w2 = ((b[0] - a[0]) * (q[1] - a[1]) - (q[0] - a[0]) * (b[1] - a[1])) / det
  return [1 - w1 - w2, w1, w2]
}

/** How far a plane point lies from a triangle (0 inside), in its plane. */
function fromTriangle(q: [number, number], corners: [number, number][]): number {
  const w = weights(q, corners[0], corners[1], corners[2])
  if (w && w.every((x) => x >= 0)) return 0
  let best = Infinity
  for (let i = 0; i < 3; i++) {
    const a = corners[i]
    const b = corners[(i + 1) % 3]
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
    const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
    best = Math.min(best, Math.hypot(q[0] - a[0] - dx * t, q[1] - a[1] - dy * t))
  }
  return best
}

/** The texture place at a plane point of a triangle, by its weights (unclamped: a point on an edge). */
function textureAt(tri: Tri, q: [number, number]): [number, number] | null {
  if (!tri.tex) return null
  const corners = tri.p.map((p) => on(tri, p)) as [number, number][]
  const w = weights(q, corners[0], corners[1], corners[2])
  if (!w) return null
  return [0, 1].map((k) => w[0] * tri.tex![0][k] + w[1] * tri.tex![1][k] + w[2] * tri.tex![2][k]) as [number, number]
}

/** Metres one tile covers along u and along v, from a triangle's corners and texture places. */
function tileOf(p: [V3, V3, V3], tex: [[number, number], [number, number], [number, number]]): [number, number] {
  const [e1, e2] = [sub(p[1], p[0]), sub(p[2], p[0])]
  const [t1, t2] = [
    [tex[1][0] - tex[0][0], tex[1][1] - tex[0][1]],
    [tex[2][0] - tex[0][0], tex[2][1] - tex[0][1]],
  ]
  const det = t1[0] * t2[1] - t2[0] * t1[1]
  if (Math.abs(det) < 1e-14) return [0, 0]
  const du: V3 = [0, 1, 2].map((k) => (e1[k] * t2[1] - e2[k] * t1[1]) / det) as V3
  const dv: V3 = [0, 1, 2].map((k) => (e2[k] * t1[0] - e1[k] * t2[0]) / det) as V3
  return [len(du), len(dv)]
}

/** Inside a wall's body by more than HIDDEN, between its bottom and top (a wall's own faces are on its edge, not in it). */
function hidden(q: V3, walls: readonly FitWall[]): boolean {
  return walls.some((wall) => {
    if (q[1] < wall.bottom || q[1] > wall.top) return false
    for (let k = 0; k + 1 < wall.points.length; k++) {
      const [a, b] = [wall.points[k], wall.points[k + 1]]
      const length = Math.hypot(b.x - a.x, b.z - a.z)
      if (length < 1e-9) continue
      const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
      const t = (q[0] - a.x) * u.x + (q[2] - a.z) * u.z
      const off = (q[0] - a.x) * u.z - (q[2] - a.z) * u.x
      if (t >= 0 && t <= length && off < wall.left - SEAM.HIDDEN && off > -wall.right + SEAM.HIDDEN) return true
    }
    return false
  })
}

const round = (x: number, step: number) => Math.round(x / step)

/** The upright and flat triangles of every face, upright ones hidden in a wall left out, each with its plane's outline edges. */
function trianglesOf(faces: readonly FitFace[], walls: readonly FitWall[]): Tri[] {
  const out: Tri[] = []
  // A part is its key: faces given under one key are one part.
  const first = new Map<string, number>()
  faces.forEach((face, index) => first.has(face.key) || first.set(face.key, index))
  faces.forEach((face, faceIndex) => {
    const part = first.get(face.key)!
    // Tops are read where floors meet floors: a floor's, a room's floor, a roof's (a terrace on a flat roof). A wall's
    // top lies under what rests on it, and an underside is hidden by the ceiling under it or meets a wall's face.
    const tops = /^(floor|room|roof):/.test(face.key)
    const mine: Tri[] = []
    for (let i = 0; i + 8 < face.triangles.length; i += 9) {
      const T = face.triangles
      const p: [V3, V3, V3] = [
        [T[i], T[i + 1], T[i + 2]],
        [T[i + 3], T[i + 4], T[i + 5]],
        [T[i + 6], T[i + 7], T[i + 8]],
      ]
      const normal = crossV(sub(p[1], p[0]), sub(p[2], p[0]))
      const size = len(normal)
      if (size < 1e-12) continue
      const flat = Math.abs(normal[1]) / size >= SEAM.FLAT
      if (flat ? !tops || normal[1] < 0 : Math.abs(normal[1]) / size > 0.045) continue
      const across = Math.hypot(normal[0], normal[2])
      const n: V3 = flat ? [0, Math.sign(normal[1]), 0] : [normal[0] / across, 0, normal[2] / across]
      // A top's centre may lie in a wall where most of it does not: its points are read where it meets (touching).
      const centre = lerp(lerp(p[0], p[1], 0.5), p[2], 1 / 3)
      if (!flat && hidden(centre, walls)) continue
      const k = (i / 9) * 6
      const X = face.texture
      const tex = X ? ([[X[k], X[k + 1]], [X[k + 2], X[k + 3]], [X[k + 4], X[k + 5]]] as Tri['tex']) : null
      // A top at its mean height (its corners within 2.6° of level).
      const d = flat ? (n[1] * (p[0][1] + p[1][1] + p[2][1])) / 3 : dot(n, p[0])
      mine.push({
        part,
        face: faceIndex,
        plane: flat ? `f${n[1]}:${round(d, 0.0001)}` : `${round(Math.atan2(n[2], n[0]), 0.002)}:${round(d, 0.0001)}`,
        p,
        n,
        t: flat ? [1, 0, 0] : [-n[2], 0, n[0]],
        w: flat ? [0, 0, 1] : [0, 1, 0],
        flat,
        d,
        tex,
        tile: tex ? tileOf(p, tex) : [0, 0],
        box: [Math.min(p[0][0], p[1][0], p[2][0]), Math.min(p[0][2], p[1][2], p[2][2]), Math.max(p[0][0], p[1][0], p[2][0]), Math.max(p[0][2], p[1][2], p[2][2])],
        outline: [],
      })
    }
    // An edge drawn once in its plane is that plane's outline; one shared by two triangles is inside it.
    const key = (a: V3) => a.map((x) => round(x, 0.0001)).join(',')
    const edgeKey = (plane: string, a: V3, b: V3) => `${plane}|${[key(a), key(b)].sort().join('|')}`
    const count = new Map<string, number>()
    for (const tri of mine) for (let e = 0; e < 3; e++) count.set(edgeKey(tri.plane, tri.p[e], tri.p[(e + 1) % 3]), (count.get(edgeKey(tri.plane, tri.p[e], tri.p[(e + 1) % 3])) ?? 0) + 1)
    for (const tri of mine)
      for (let e = 0; e < 3; e++) {
        const [a, b] = [tri.p[e], tri.p[(e + 1) % 3]]
        if (count.get(edgeKey(tri.plane, a, b)) === 1) tri.outline.push([a, b])
      }
    out.push(...mine)
  })
  return out
}

/** The part of triangle `b` (in a's plane) over triangle `a`, as a polygon (Sutherland–Hodgman). */
const ringArea = (ring: readonly [number, number][]) => Math.abs(ring.reduce((sum, [x, y], k) => sum + x * ring[(k + 1) % ring.length][1] - ring[(k + 1) % ring.length][0] * y, 0)) / 2

const ringLength = (ring: readonly [number, number][]) => ring.reduce((sum, [x, y], k) => sum + Math.hypot(ring[(k + 1) % ring.length][0] - x, ring[(k + 1) % ring.length][1] - y), 0)

/**
 * What the pieces leave of a triangle (all in its plane): the area, and the widest piece's width, twice its area over
 * its outline's length (a strip's width; half a square's side). A piece two pieces cover counts once.
 */
function uncovered(triangle: [number, number][], pieces: readonly [number, number][][]): { area: number; widest: number } {
  try {
    const left = polygonClipping.difference([triangle], ...pieces.map((piece) => [piece]))
    let [area, widest] = [0, 0]
    for (const [outer, ...holes] of left) {
      const size = ringArea(outer) - holes.reduce((sum, ring) => sum + ringArea(ring), 0)
      const outline = ringLength(outer) + holes.reduce((sum, ring) => sum + ringLength(ring), 0)
      area += size
      if (outline > 0) widest = Math.max(widest, (2 * size) / outline)
    }
    return { area, widest }
  } catch {
    // The clipper failed on slivers: read the face as seen.
    return { area: ringArea(triangle), widest: Infinity }
  }
}

function clip(subject: [number, number][], by: [number, number][]): [number, number][] {
  const area = (by[1][0] - by[0][0]) * (by[2][1] - by[0][1]) - (by[2][0] - by[0][0]) * (by[1][1] - by[0][1])
  const clipper = area < 0 ? [...by].reverse() : by
  let out = subject
  for (let i = 0; i < 3 && out.length; i++) {
    const [a, b] = [clipper[i], clipper[(i + 1) % 3]]
    const side = (q: [number, number]) => (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])
    const next: [number, number][] = []
    for (let k = 0; k < out.length; k++) {
      const [p, q] = [out[k], out[(k + 1) % out.length]]
      const [sp, sq] = [side(p), side(q)]
      if (sp >= 0) next.push(p)
      if (sp >= 0 !== sq >= 0) {
        const s = sp / (sp - sq)
        next.push([p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s])
      }
    }
    out = next
  }
  return out
}

/**
 * Where outline edges of `b` lie on `a` (within TOUCH in a's plane, within PROUD across it) and no wall hides them:
 * sample points.
 */
function touching(a: Tri, b: Tri, walls: readonly FitWall[]): V3[] {
  const corners = a.p.map((p) => on(a, p))
  const found: V3[] = []
  for (const [p, q] of b.outline)
    for (const s of [0.25, 0.5, 0.75]) {
      const x = lerp(p, q, s)
      if (Math.abs(dot(a.n, x) - a.d) > SEAM.PROUD) continue
      if (fromTriangle(on(a, x), corners) <= SEAM.TOUCH && !hidden(x, walls)) found.push(x)
    }
  return found
}

/** The pattern's offset in metres between two triangles at a point, modulo the tile: along u and along v. */
function patternOffs(a: Tri, b: Tri, x: V3): [number, number] {
  const [ta, tb] = [textureAt(a, on(a, x)), textureAt(b, on(b, x))]
  if (!ta || !tb) return [0, 0]
  const wrap = (v: number) => Math.abs(v - Math.round(v))
  return [wrap(ta[0] - tb[0]) * Math.max(a.tile[0], b.tile[0]), wrap(ta[1] - tb[1]) * Math.max(a.tile[1], b.tile[1])]
}

/** v43 (J2): the last fitSeams call's pattern breaks left out as where a closed run starts again */
export const runBreaksSeen: { a: string; b: string; by: number; at: { x: number; y: number; z: number } }[] = []

/** v43: the last fitSeams call's pattern breaks split along u and v, worst per pair (to tell a height offset from a run's) */
export const patternSplits = new Map<string, { a: string; b: string; u: number; v: number }>()

/**
 * v43 (J1): the seams between upright faces, and between tops (floors meeting floors). Faces inside a wall's body are
 * hidden and left out; a part's own pieces in one plane never meet themselves. Tops that overlap are the fit check's
 * shared planes, not a seam; a top's edge over another's a few millimetres up is a step (proud), up to STEP. Each pair
 * of parts is reported once per kind, at its worst.
 */
/** v43 (rule f): the last fitSeams call's offsets read as a curve leaving a face, with where the two touch (to check by hand) */
export const curvesLeaving: (FitSeam & { touch: { x: number; y: number; z: number }; apart: number; turn: number; why: 'chords' | 'leaving' })[] = []

/** v43: the last fitSeams call's triangles left out as covered back to back, with the parts covering them (to check by hand) */
export const backedFaces: { part: string; centre: V3; n: V3; area: number; covered: number; by: string[] }[] = []

/** v43 (J2): where a run a shown mesh was laid by starts again, and that mesh's part */
export interface FitBreak extends RunBreak {
  part: string
}

export function fitSeams(faces: readonly FitFace[], walls: readonly FitWall[], breaks: readonly FitBreak[] = []): FitSeam[] {
  curvesLeaving.length = 0
  backedFaces.length = 0
  patternSplits.clear()
  runBreaksSeen.length = 0
  // v43 (SPEC v43 J2): where a run starts again (uprightFaceUVs' runBreaks), a pattern may break along it (in u, not v),
  // between the faces showing it: of the part that recorded it, at their heights, facing its way.
  const atBreak = (a: Tri, b: Tri, q: V3, v: number) =>
    v <= SEAM.PATTERN &&
    breaks.some(
      (at) =>
        (at.part === faces[a.face].key || at.part === faces[b.face].key) &&
        q[1] >= at.y[0] - SEAM.BREAK &&
        q[1] <= at.y[1] + SEAM.BREAK &&
        Math.hypot(q[0] - at.x, q[2] - at.z) <= SEAM.BREAK &&
        [a, b].some((t) => (t.n[0] * at.n.x + t.n[2] * at.n.z) / (Math.hypot(t.n[0], t.n[2]) || 1) >= SEAM.CURVE_FACING),
    )
  const tris = trianglesOf(faces, walls)
  // Each triangle in every cell its box (out by PROUD) covers; a pair is compared once, in the first cell both are in
  // (no set of pairs seen: a large house has tens of millions).
  const cell = (v: number) => Math.floor(v / SEAM.CELL)
  const first = tris.map((tri) => [cell(tri.box[0] - SEAM.PROUD), cell(tri.box[1] - SEAM.PROUD)] as const)
  const grid = new Map<string, { gx: number; gz: number; list: number[] }>()
  tris.forEach((tri, i) => {
    for (let gx = first[i][0]; gx <= cell(tri.box[2] + SEAM.PROUD); gx++)
      for (let gz = first[i][1]; gz <= cell(tri.box[3] + SEAM.PROUD); gz++) {
        const key = `${gx},${gz}`
        let here = grid.get(key)
        if (!here) grid.set(key, (here = { gx, gz, list: [] }))
        here.list.push(i)
      }
  })
  // v43: a face another part's covers back to back (two bodies touching there, one each side, as two rooms' slabs
  // meeting) is inside them both, unseen: how much of each upright triangle is so covered.
  // Each triangle's pieces covered, in its own plane's (across, up); the same piece covered by two parts counts once.
  const pieces = new Map<number, [number, number][][]>()
  const coveredBy = new Map<number, Set<string>>()
  for (const { gx, gz, list } of grid.values())
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const [ia, ib] = list[i] < list[j] ? [list[i], list[j]] : [list[j], list[i]]
        if (Math.max(first[ia][0], first[ib][0]) !== gx || Math.max(first[ia][1], first[ib][1]) !== gz) continue
        const [a, b] = [tris[ia], tris[ib]]
        if (a.part === b.part || a.flat || b.flat || dot(a.n, b.n) > -SEAM.FACING) continue
        // b must reach a's plane (corners each side of it, or one in it) ...
        const sides = b.p.map((p) => dot(a.n, p) - a.d)
        if (Math.min(...sides) > SEAM.FLICKER || Math.max(...sides) < -SEAM.FLICKER) continue
        const overlap = clip(b.p.map((p) => on(a, p)), a.p.map((p) => on(a, p)))
        if (overlap.length < 3) continue
        // ... and lie in it all over the overlap, not only where its plane crosses (a face turned a few degrees).
        const lifted = overlap.map(([x, y]) => [0, 1, 2].map((k) => a.t[k] * x + a.w[k] * y + a.n[k] * a.d) as V3)
        if (lifted.some((q) => Math.abs(dot(b.n, q) - b.d) > SEAM.FLICKER)) continue
        // b's plane runs across the other way (its normal is a's turned round), so its across is a's negated.
        for (const [i, other, piece] of [[ia, b, overlap], [ib, a, overlap.map(([x, y]) => [-x, y] as [number, number])]] as const) {
          // Glass hides nothing behind it.
          if (faces[other.face].seeThrough) continue
          pieces.set(i, [...(pieces.get(i) ?? []), piece])
          coveredBy.set(i, (coveredBy.get(i) ?? new Set()).add(faces[other.face].key))
        }
      }
  const hiddenTris = new Set<number>()
  for (const [i, list] of pieces) {
    const tri = tris[i]
    const { p, n } = tri
    const area = len(crossV(sub(p[1], p[0]), sub(p[2], p[0]))) / 2
    const left = uncovered(p.map((q) => on(tri, q)), list)
    // Seen where any piece left uncovered is wider than FLICKER (a share of the area would hide a notch a few
    // centimetres across in a big face, or a strip at the end of a long one).
    if (left.widest > SEAM.FLICKER) continue
    hiddenTris.add(i)
    backedFaces.push({ part: faces[tri.face].key, centre: lerp(lerp(p[0], p[1], 0.5), p[2], 1 / 3), n, area, covered: area - left.area, by: [...(coveredBy.get(i) ?? [])] })
  }
  const unseen = (i: number) => hiddenTris.has(i)
  const worst = new Map<string, FitSeam>()
  const report = (kind: FitSeam['kind'], a: Tri, b: Tri, by: number, at: V3) => {
    const [one, other] = a.part <= b.part ? [a, b] : [b, a]
    const key = `${kind}|${one.part}|${other.part}`
    const seen = worst.get(key)
    if (!seen || by > seen.by) worst.set(key, { kind, top: a.flat, a: faces[one.face].key, b: faces[other.face].key, by, at: { x: at[0], y: at[1], z: at[2] } })
  }
  // v43 (rule f): offsets are weighed once every pair is seen, against where the same two parts touch.
  const curved = curvedPlanes(tris)
  const pairOf = (a: Tri, b: Tri) => (a.part <= b.part ? `${a.part}|${b.part}` : `${b.part}|${a.part}`)
  const touches = new Map<string, V3[]>()
  const offsets: { a: Tri; b: Tri; by: number; at: V3 }[] = []
  const touch = (a: Tri, b: Tri, at: V3) => {
    const key = pairOf(a, b)
    const list = touches.get(key)
    if (list) list.push(at)
    else touches.set(key, [at])
  }
  for (const { gx, gz, list } of grid.values())
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const [ia, ib] = list[i] < list[j] ? [list[i], list[j]] : [list[j], list[i]]
        if (Math.max(first[ia][0], first[ib][0]) !== gx || Math.max(first[ia][1], first[ib][1]) !== gz) continue
        const [a, b] = [tris[ia], tris[ib]]
        if (a.part === b.part && a.plane === b.plane) continue
        if (unseen(ia) || unseen(ib)) continue
        // Neither an offset nor a pattern between faces turned a real corner or more apart.
        if (dot(a.n, b.n) < SEAM.CORNER) continue
        if (a.box[0] > b.box[2] + SEAM.PROUD || b.box[0] > a.box[2] + SEAM.PROUD || a.box[1] > b.box[3] + SEAM.PROUD || b.box[1] > a.box[3] + SEAM.PROUD) continue
        const facing = dot(a.n, b.n)
        // Offsets and flicker, between two parts facing one way (two tops: only where an edge meets, see above).
        if (a.part !== b.part && facing >= SEAM.FACING && a.flat === b.flat) {
          const overlap = clip(b.p.map((p) => on(a, p)), a.p.map((p) => on(a, p)))
          const xs = overlap.map((q) => q[0])
          const ys = overlap.map((q) => q[1])
          const wide = overlap.length >= 3 && Math.max(...xs) - Math.min(...xs) > SEAM.OVERLAP && Math.max(...ys) - Math.min(...ys) > SEAM.OVERLAP
          if (wide && !a.flat) {
            // How far apart they are where they overlap: from the overlap's middle on a's plane to b's (a long face
            // beside a short, slightly turned one is far from it at its own middle).
            const centre = [xs.reduce((s, x) => s + x, 0) / xs.length, ys.reduce((s, y) => s + y, 0) / ys.length]
            const at = [0, 1, 2].map((k) => a.t[k] * centre[0] + a.w[k] * centre[1] + a.n[k] * a.d) as V3
            const apart = Math.abs(dot(b.n, at) - b.d)
            if (apart < SEAM.FLICKER) report('flicker', a, b, apart, at)
            else if (apart <= SEAM.PROUD) offsets.push({ a, b, by: apart, at })
          } else {
            for (const [x, y] of [
              [a, b],
              [b, a],
            ] as const) {
              const meets = touching(x, y, walls)
              if (!meets.length) continue
              const gaps = meets.map((q) => Math.abs(dot(x.n, q) - x.d))
              gaps.forEach((gap, k) => gap < SEAM.FLICKER && touch(a, b, meets[k]))
              const apart = Math.max(...gaps)
              if (apart >= SEAM.FLICKER && apart <= (a.flat ? SEAM.STEP : SEAM.PROUD)) offsets.push({ a, b, by: apart, at: meets[gaps.indexOf(apart)] })
            }
          }
        }
        // Pattern breaks, between faces of one paint meeting at less than a real corner.
        if (a.tex && b.tex && faces[a.face].paint === faces[b.face].paint && facing >= SEAM.CORNER) {
          for (const [x, y] of [
            [a, b],
            [b, a],
          ] as const)
            for (const q of touching(x, y, walls)) {
              const [u, v] = patternOffs(x, y, q)
              const off = Math.max(u, v)
              if (off <= SEAM.PATTERN) continue
              if (atBreak(x, y, q, v)) {
                runBreaksSeen.push({ a: faces[a.face].key, b: faces[b.face].key, by: off, at: { x: q[0], y: q[1], z: q[2] } })
                continue
              }
              report('pattern', a, b, off, q)
              const key = pairOf(a, b)
              const seen = patternSplits.get(key)
              if (!seen || off > Math.max(seen.u, seen.v)) patternSplits.set(key, { a: faces[a.face].key, b: faces[b.face].key, u, v })
            }
        }
      }
  // An offset between a curved part and another is no step where it is no more than the two chords' sags (two cuts of
  // one curve), or where the curve leaves a face that bends far less (a straight one): the two touch close enough by
  // (within the reach of a BEND curve) and their faces are turned from each other enough to have opened the gap since (a
  // wedge from the touch: turn × distance = gap; a curve: twice that; a step: none). The touch is where an edge of one
  // lies on the other (sampled, as `touching`), or a corner of one lies in the other's plane: a curved wall's face
  // tangent to a floor's edge where the edge's face starts inside the wall.
  const cornersOf = new Map<number, V3[]>()
  for (const tri of tris) {
    if (tri.flat) continue
    const list = cornersOf.get(tri.part)
    if (list) list.push(...tri.p)
    else cornersOf.set(tri.part, [...tri.p])
  }
  for (const { a, b, by, at } of offsets) {
    const [ca, cb] = [curved.get(a), curved.get(b)]
    if (!ca && !cb) {
      report('proud', a, b, by, at)
      continue
    }
    const turn = Math.abs(a.n[0] * b.n[2] - a.n[2] * b.n[0])
    const leaving = (touch: V3, why: 'chords' | 'leaving') =>
      curvesLeaving.push({
        kind: 'proud',
        top: a.flat,
        a: faces[a.face].key,
        b: faces[b.face].key,
        by,
        at: { x: at[0], y: at[1], z: at[2] },
        touch: { x: touch[0], y: touch[1], z: touch[2] },
        apart: Math.hypot(touch[0] - at[0], touch[2] - at[2]),
        turn: (Math.asin(Math.min(1, turn)) * 180) / Math.PI,
        why,
      })
    // Two parts cut from one curve each take their own chords, each standing inside the curve by up to its sag: that far
    // apart is the chords, not a step.
    if (by <= (ca?.sag ?? 0) + (cb?.sag ?? 0)) {
      leaving(at, 'chords')
      continue
    }
    // Only a face that bends far less than the curve beside it (a straight one) is left by it; two bending alike (an edge
    // on the curve below it) never leave each other, and an offset between them is a step.
    const [ka, kb] = [ca?.bend ?? 0, cb?.bend ?? 0]
    if (Math.min(ka, kb) > Math.max(ka, kb) / 4) {
      report('proud', a, b, by, at)
      continue
    }
    const reach = Math.sqrt(2 * by * SEAM.BEND)
    const opens = (q: V3) => {
      const apart = Math.hypot(q[0] - at[0], q[2] - at[2])
      return apart <= reach && turn * apart >= by / 2
    }
    const lying = (part: number, on: Tri) => (cornersOf.get(part) ?? []).filter((q) => Math.abs(dot(on.n, q) - on.d) < SEAM.FLICKER)
    const touch = touches.get(pairOf(a, b))?.find(opens) ?? lying(b.part, a).find(opens) ?? lying(a.part, b).find(opens)
    if (!touch) report('proud', a, b, by, at)
    else leaving(touch, 'leaving')
  }
  return [...worst.values()]
}

/**
 * v43 (rule f): the upright triangles of curved parts, those with another upright face of their part turned from theirs
 * by under 10°, and how each bends: `bend`, radians a metre (the angle to the nearest-turned face over its own width;
 * a straight run beside a curve's chord bends little), and `sag`, how far a chord stands inside the curve it is cut from
 * (angle × width / 8, the narrower of the two; 0 past CHORD_SAG, no curve's chord).
 */
function curvedPlanes(tris: readonly Tri[]): Map<Tri, { bend: number; sag: number }> {
  // Each part's upright planes, with how wide each is along the face.
  const planes = new Map<number, Map<string, { n: V3; from: number; to: number }>>()
  for (const tri of tris) {
    if (tri.flat) continue
    let mine = planes.get(tri.part)
    if (!mine) planes.set(tri.part, (mine = new Map()))
    let plane = mine.get(tri.plane)
    if (!plane) mine.set(tri.plane, (plane = { n: tri.n, from: Infinity, to: -Infinity }))
    for (const p of tri.p) {
      const s = dot(p, tri.t)
      plane.from = Math.min(plane.from, s)
      plane.to = Math.max(plane.to, s)
    }
  }
  const curves = new Map<string, { bend: number; sag: number } | null>()
  const out = new Map<Tri, { bend: number; sag: number }>()
  for (const tri of tris) {
    if (tri.flat) continue
    const key = `${tri.part}|${tri.plane}`
    if (!curves.has(key)) {
      const mine = planes.get(tri.part)!
      const own = mine.get(tri.plane)!
      let nearest: { angle: number; width: number } | null = null
      for (const other of mine.values()) {
        const c = dot(other.n, own.n)
        if (c < SEAM.CURVE || c > 1 - 1e-9) continue
        const angle = Math.acos(c)
        if (!nearest || angle < nearest.angle) nearest = { angle, width: other.to - other.from }
      }
      const width = own.to - own.from
      const sag = nearest ? (nearest.angle * Math.min(width, nearest.width)) / 8 : 0
      curves.set(key, nearest && width > 0 ? { bend: nearest.angle / width, sag: sag <= SEAM.CHORD_SAG ? sag : 0 } : null)
    }
    const curve = curves.get(key)
    if (curve) out.set(tri, curve)
  }
  return out
}
