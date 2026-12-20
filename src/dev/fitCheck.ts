// v42 (SPEC v42 rule F1): the fit check. It measures what the scene draws, not what the doc says, so it sees what the
// user sees: a part resting on a wall that leaves some of the wall's top bare (a ledge), a floor's edge that stops just
// past a wall's face, two parts' surfaces in one plane (they flicker), and a sliver left between two parts at one
// height; v43 (S1), a jog drawing added to a floor's edge (fitSteps); v43 (J1), seams: faces a hair proud of each other,
// flickering, or one paint's pattern starting again where parts meet (fitSeams, read by sceneFaces). Dev only: nothing in the app imports this. In a
// page of the dev server:
//   const { runFitCheck } = await import('/src/dev/fitCheck.ts'); const report = await runFitCheck()
import polygonClipping, { type Geom, type MultiPolygon, type Polygon } from 'polygon-clipping'
import type { Mesh, Object3D } from 'three'
import type { HouseDoc, Vec2 } from '../core/types'
import { CATALOG_SHOWN, UV_KEYS } from '../features/catalog/nodeSlots'
import { fitSeams, type FitBreak, type FitFace, type FitSeam } from './fitSeams'
import { docOutlines, fitSteps, type FitOutline, type FitStep } from './fitSteps'
import type { RunBreak } from '../features/finishes/uv'

/** One drawn part: every triangle it shows, in world coordinates (x, y, z per corner, three corners per triangle). */
export interface FitPart {
  /** `wall:<id>`, `floor:<id>`, `room:<level>:<id>:<part>` …: what a finding names */
  key: string
  triangles: ArrayLike<number>
}

/** A wall as the check reads it: its drawn line (a curved one by its chords), its faces and its height in the house. */
export interface FitWall {
  id: string
  points: readonly Vec2[]
  /** how far each face lies from the line; `left` is the face on the left of the line's direction */
  left: number
  right: number
  bottom: number
  top: number
  /** v42 (SPEC v42 rule F6): how far the wall's top reaches square past each end's point (half its thickness at a free end); left out, measured from the wall's drawn triangles (drawnEnds) */
  ends?: [number, number]
  /** v44 (SPEC v44 D4): stretches along the wall, metres from its first point, where a window runs up out of its top: it has no top there */
  open?: readonly (readonly [number, number])[]
}

/** a wall's top bare beside a part resting on it, along `from`…`to` metres of the wall (past an end: negative or past its length) */
export interface Ledge {
  wall: string
  from: number
  to: number
  /** the widest bare width across the wall's top, metres */
  bare: number
  /** 'end': the top of a free end's reach is bare beyond a part resting on the wall up to its end */
  side: 'left' | 'right' | 'both' | 'end'
  /** the parts resting on the wall there */
  parts: string[]
}

/** a part's edge that ends just past a wall's face: further than the proud allowance, closer than a wall's half */
export interface NearMiss {
  wall: string
  from: number
  to: number
  /** how far past the face the part ends, metres (the most along the stretch) */
  past: number
  side: 'left' | 'right'
  part: string
}

/** two parts' surfaces in one plane, facing the same way, over this much area not hidden in a wall */
export interface SharedPlane {
  a: string
  b: string
  y: number
  facing: 'up' | 'down'
  area: number
  /** about how wide the shared area is: twice the area over its outline's length */
  width: number
  /** where: the shared area's bounds on the plan, [x0, z0, x1, z1] */
  box: [number, number, number, number]
}

/** a sliver between two parts' tops at one height, with nothing (no wall) in it */
export interface PartGap {
  a: string
  b: string
  y: number
  /** the narrowest and widest gap found, metres */
  min: number
  max: number
  /** metres of `a`'s edge along which it was found */
  length: number
  /** where on the plan it was first found: the point on `a`'s edge */
  at: Vec2
}

/** v42 (SPEC v42 rule R1): a solid railing as the check reads it, its points from the doc (its body from the scene) */
export interface FitRailing {
  id: string
  nodes: readonly Vec2[]
}

/**
 * v42 (R1) a solid railing out of line with a wall: `proud` / `short`, a side of its body past or short of the face of
 * the wall below it, along `from`…`to` metres of the wall; `notch`, the outer corner of two walls' faces under a
 * corner of it not covered; `gap`, an end stopping short of the face of a wall it meets on its own level.
 */
export interface RailingMisfit {
  railing: string
  wall: string
  kind: 'proud' | 'short' | 'notch' | 'gap'
  side?: 'left' | 'right'
  from?: number
  to?: number
  /** the most past (proud), short (short), uncovered (notch) or open (gap), metres */
  by: number
  at: Vec2
}

export interface FitReport {
  ledges: Ledge[]
  nearMisses: NearMiss[]
  sharedPlanes: SharedPlane[]
  gaps: PartGap[]
  railings: RailingMisfit[]
  /** v43 (S1): jogs drawing added to a part's edge */
  steps: FitStep[]
}

/** The tolerances (DECISIONS "v42 phase 1"). */
export const FIT = {
  /** a part's underside within this of a wall's top rests on it */
  REST: 0.005,
  /** a part may end this far past a wall's face and still be flush (SLAB_PROUD and a roof's 4 mm are inside it) */
  PROUD: 0.005,
  /** past the face by more than PROUD and at most this, a part's edge is a near miss */
  NEAR: 0.08,
  /** less bare than this across a wall's top is no ledge */
  BARE: 0.001,
  /** two horizontal surfaces closer than this in height share a plane */
  PLANE: 0.0025,
  /** shared area below this, m², is not reported */
  AREA: 0.0001,
  /** a surface facing the same way up to this far in front of a shared plane hides it */
  COVER: 0.01,
  /** a gap is looked for up to this far out of a part's edge */
  GAP_REACH: 0.15,
  /** tops within this in height are at one height, for gaps */
  GAP_LEVEL: 0.005,
  /** sample spacing along a wall and along an edge, and across a wall */
  ALONG: 0.05,
  ACROSS: 0.001,
} as const

// ---- triangles ------------------------------------------------------------------------------------------------

interface Flat {
  /** corners on the x/z plane */
  a: Vec2
  b: Vec2
  c: Vec2
  y: number
  up: boolean
  box: [number, number, number, number]
}

/** The part's horizontal triangles (normal within 2.6° of straight up or down), each at its mean height. */
function flats(part: FitPart): Flat[] {
  const t = part.triangles
  const out: Flat[] = []
  for (let i = 0; i + 8 < t.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [t[i], t[i + 1], t[i + 2], t[i + 3], t[i + 4], t[i + 5], t[i + 6], t[i + 7], t[i + 8]]
    const ux = bx - ax, uy = by - ay, uz = bz - az
    const vx = cx - ax, vy = cy - ay, vz = cz - az
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    const length = Math.hypot(nx, ny, nz)
    if (length < 1e-12 || Math.abs(ny) / length < 0.999) continue
    // An underside on the ground rests on it: never seen.
    if (ny < 0 && Math.max(ay, by, cy) <= FIT.PLANE) continue
    out.push({
      a: { x: ax, z: az },
      b: { x: bx, z: bz },
      c: { x: cx, z: cz },
      y: (ay + by + cy) / 3,
      up: ny > 0,
      box: [Math.min(ax, bx, cx), Math.min(az, bz, cz), Math.max(ax, bx, cx), Math.max(az, bz, cz)],
    })
  }
  return out
}

const cross = (o: Vec2, p: Vec2, q: Vec2) => (p.x - o.x) * (q.z - o.z) - (p.z - o.z) * (q.x - o.x)

/** True when p is inside triangle abc or on its edge (either winding). */
function inTriangle(p: Vec2, f: Flat): boolean {
  if (p.x < f.box[0] - 1e-7 || p.x > f.box[2] + 1e-7 || p.z < f.box[1] - 1e-7 || p.z > f.box[3] + 1e-7) return false
  const d1 = cross(f.a, f.b, p)
  const d2 = cross(f.b, f.c, p)
  const d3 = cross(f.c, f.a, p)
  const e = 1e-10
  const negative = d1 < -e || d2 < -e || d3 < -e
  const positive = d1 > e || d2 > e || d3 > e
  return !(negative && positive)
}

// ---- ledges and near misses ------------------------------------------------------------------------------------

/** The wall's line as pieces with their arc length from its start, unit direction and left normal. */
function pieces(points: readonly Vec2[]) {
  let s = 0
  return points.slice(1).map((q, i) => {
    const p = points[i]
    const length = Math.hypot(q.x - p.x, q.z - p.z)
    const u = length > 0 ? { x: (q.x - p.x) / length, z: (q.z - p.z) / length } : { x: 1, z: 0 }
    const piece = { p, from: s, length, u, n: { x: u.z, z: -u.x } }
    s += length
    return piece
  })
}

interface Sample {
  s: number
  bare: number
  side: 'left' | 'right' | 'both' | null
  parts: string[]
  near: { past: number; side: 'left' | 'right'; part: string }[]
}

/** Runs of consecutive samples (ALONG apart) for which `pick` gives a value, as [from, to, values]. */
function runs<T>(samples: readonly Sample[], pick: (sample: Sample) => T | null): [number, number, T[]][] {
  const out: [number, number, T[]][] = []
  let open: [number, number, T[]] | null = null
  for (const sample of samples) {
    const value = pick(sample)
    if (value === null) {
      open = null
      continue
    }
    if (open && sample.s - open[1] <= FIT.ALONG * 1.5) {
      open[1] = sample.s
      open[2].push(value)
    } else {
      open = [sample.s, sample.s, [value]]
      out.push(open)
    }
  }
  return out
}

/**
 * Only a drawn floor's edge can be a near miss: a roof's stands past a wall's face by its overhang and a room's slab
 * follows its own walls, both on purpose.
 */
const mayOverhang = (key: string) => !key.startsWith('floor:')

function wallFindings(wall: FitWall, resting: readonly { key: string; flat: Flat }[]): { ledges: Ledge[]; nearMisses: NearMiss[] } {
  const along = pieces(wall.points)
  const total = along.reduce((sum, piece) => sum + piece.length, 0)
  const thickness = wall.left + wall.right
  const samples: Sample[] = []
  // The ends are left out: what a junction or a free end does there is not a part resting along the wall.
  for (let s = thickness; s <= total - thickness + 1e-9; s += FIT.ALONG) {
    const piece = along.find((k) => s <= k.from + k.length + 1e-9) ?? along.at(-1)!
    const c = { x: piece.p.x + piece.u.x * (s - piece.from), z: piece.p.z + piece.u.z * (s - piece.from) }
    const near = resting.filter(({ flat }) => {
      const r = Math.max(wall.left, wall.right) + FIT.NEAR + 0.01
      return flat.box[0] <= c.x + r && flat.box[2] >= c.x - r && flat.box[1] <= c.z + r && flat.box[3] >= c.z - r
    })
    if (!near.length) continue
    // v44 (D4): no top where a window runs up through it, so nothing rests there.
    if (wall.open?.some(([a, b]) => s > a - thickness && s < b + thickness)) continue
    // Across the wall from just past its right face to just past its left, 1 mm apart: who covers each point.
    const from = -wall.right - FIT.NEAR - FIT.ACROSS
    const steps = Math.round((wall.left + wall.right + 2 * (FIT.NEAR + FIT.ACROSS)) / FIT.ACROSS)
    const cover: (string | null)[] = []
    for (let k = 0; k <= steps; k++) {
      const u = from + k * FIT.ACROSS
      const p = { x: c.x + piece.n.x * u, z: c.z + piece.n.z * u }
      cover.push(near.find(({ flat }) => inTriangle(p, flat))?.key ?? null)
    }
    const at = (u: number) => Math.round((u - from) / FIT.ACROSS)
    // The wall's top, less a millimetre at each face (a part ending on the face counts as covering it).
    const [top0, top1] = [at(-wall.right + FIT.ACROSS), at(wall.left - FIT.ACROSS)]
    const top = cover.slice(top0, top1 + 1)
    const covered = top.filter(Boolean).length
    const sample: Sample = { s, bare: 0, side: null, parts: [...new Set(top.filter((k): k is string => k !== null))], near: [] }
    if (covered > 0 && covered < top.length) {
      const bareRight = top.slice(0, top.length / 2).filter((k) => !k).length
      const bareLeft = top.slice(top.length / 2).filter((k) => !k).length
      sample.bare = (top.length - covered) * FIT.ACROSS
      sample.side = bareLeft && bareRight ? 'both' : bareLeft ? 'left' : 'right'
      if (sample.bare < FIT.BARE) sample.side = null
    }
    // Past each face: covered at the face, then ending within NEAR of it.
    for (const side of ['left', 'right'] as const) {
      const face = side === 'left' ? top1 : top0
      const key = cover[face]
      if (!key) continue
      const step = side === 'left' ? 1 : -1
      let k = face
      while (k + step >= 0 && k + step < cover.length && cover[k + step]) k += step
      // From the face itself (the sample at `face` is a millimetre inside it).
      const past = Math.max(0, Math.abs(from + k * FIT.ACROSS) - (side === 'left' ? wall.left : wall.right))
      const last = cover[k]!
      const ended = k + step >= 0 && k + step < cover.length
      if (ended && past > FIT.PROUD && !mayOverhang(last)) sample.near.push({ past, side, part: last })
    }
    samples.push(sample)
  }
  const ledges = runs(samples, (sample) => (sample.side ? sample : null)).map(([from, to, found]): Ledge => {
    const sides = new Set(found.map((f) => f.side))
    return {
      wall: wall.id,
      from,
      to,
      bare: Math.max(...found.map((f) => f.bare)),
      side: sides.size > 1 || sides.has('both') ? 'both' : (found[0].side as 'left' | 'right'),
      parts: [...new Set(found.flatMap((f) => f.parts))],
    }
  })
  ledges.push(...endLedges(wall, resting, along, total))
  const nearMisses = (['left', 'right'] as const).flatMap((side) =>
    runs(samples, (sample) => sample.near.find((n) => n.side === side) ?? null).map(([from, to, found]): NearMiss => ({
      wall: wall.id,
      from,
      to,
      past: Math.max(...found.map((f) => f.past)),
      side,
      part: found[0].part,
    })),
  )
  return { ledges, nearMisses }
}

/**
 * How far the wall's top reaches square past each end's point, as drawn: of its triangles' corners at its top, near
 * the end, the farthest past the point on its left face and on its right face, the nearer of the two (a mitred corner
 * reaches past on one face only: 0). Under a millimetre counts as 0.
 */
export function drawnEnds(wall: FitWall, triangles: ArrayLike<number>): [number, number] {
  const along = pieces(wall.points)
  if (!along.length) return [0, 0]
  const thickness = wall.left + wall.right
  const reach = (end: 0 | 1): number => {
    const piece = end === 0 ? along[0] : along.at(-1)!
    const tip = end === 0 ? piece.p : { x: piece.p.x + piece.u.x * piece.length, z: piece.p.z + piece.u.z * piece.length }
    const out = end === 0 ? -1 : 1
    let [left, right] = [-Infinity, -Infinity]
    for (let i = 0; i < triangles.length; i += 3) {
      if (Math.abs(triangles[i + 1] - wall.top) > FIT.REST) continue
      const d = { x: triangles[i] - tip.x, z: triangles[i + 2] - tip.z }
      const past = (d.x * piece.u.x + d.z * piece.u.z) * out
      const across = d.x * piece.n.x + d.z * piece.n.z
      if (past < -2 * thickness || past > thickness) continue
      if (Math.abs(across - wall.left) <= FIT.ACROSS) left = Math.max(left, past)
      if (Math.abs(across + wall.right) <= FIT.ACROSS) right = Math.max(right, past)
    }
    const square = Math.min(left, right)
    return square > FIT.BARE ? square : 0
  }
  return [reach(0), reach(1)]
}

/** The parts covering the wall's top across it at c (a millimetre inside each face): one entry per millimetre. */
function topCover(wall: FitWall, resting: readonly { key: string; flat: Flat }[], c: Vec2, n: Vec2): (string | null)[] {
  const out: (string | null)[] = []
  for (let u = -wall.right + FIT.ACROSS; u <= wall.left - FIT.ACROSS + 1e-9; u += FIT.ACROSS) {
    const p = { x: c.x + n.x * u, z: c.z + n.z * u }
    out.push(resting.find(({ flat }) => inTriangle(p, flat))?.key ?? null)
  }
  return out
}

/**
 * v42 (F6): at a free end, the wall's body reaches past its point. Where a part rests on the wall's top just inside the
 * end, it must cover the top of that reach too; a bare reach is a ledge with side 'end'.
 */
function endLedges(wall: FitWall, resting: readonly { key: string; flat: Flat }[], along: ReturnType<typeof pieces>, total: number): Ledge[] {
  const found: Ledge[] = []
  ;([0, 1] as const).forEach((end) => {
    const reach = wall.ends?.[end] ?? 0
    if (reach <= FIT.BARE || !along.length) return
    const piece = end === 0 ? along[0] : along.at(-1)!
    const tip = end === 0 ? piece.p : { x: piece.p.x + piece.u.x * piece.length, z: piece.p.z + piece.u.z * piece.length }
    const out = end === 0 ? -1 : 1
    const at = (d: number) => ({ x: tip.x + piece.u.x * d * out, z: tip.z + piece.u.z * d * out })
    const inside = topCover(wall, resting, at(-FIT.ALONG / 2), piece.n)
    if (!inside.some(Boolean)) return
    const beyond = topCover(wall, resting, at(reach / 2), piece.n)
    const bare = beyond.filter((k) => !k).length * FIT.ACROSS
    if (bare < FIT.BARE) return
    const [from, to] = end === 0 ? [-reach, 0] : [total, total + reach]
    found.push({ wall: wall.id, from, to, bare, side: 'end', parts: [...new Set(inside.filter((k): k is string => k !== null))] })
  })
  return found
}

// ---- shared planes and gaps ------------------------------------------------------------------------------------

/** 0.1 mm steps: whole numbers keep polygon-clipping from giving up on near-touching edges. */
const GRID = 10000

interface Band {
  key: string
  y: number
  up: boolean
  shape: MultiPolygon
  box: [number, number, number, number]
}

const ring = (points: readonly Vec2[]): [number, number][] => points.map((p) => [Math.round(p.x * GRID), Math.round(p.z * GRID)])

/** The area of a MultiPolygon in m², and the length of its outline in metres. */
function measure(shape: MultiPolygon): { area: number; outline: number } {
  let area = 0
  let outline = 0
  for (const polygon of shape) {
    polygon.forEach((r, i) => {
      let twice = 0
      for (let k = 0; k < r.length - 1; k++) {
        twice += r[k][0] * r[k + 1][1] - r[k + 1][0] * r[k][1]
        outline += Math.hypot(r[k + 1][0] - r[k][0], r[k + 1][1] - r[k][1])
      }
      area += (i === 0 ? 1 : -1) * Math.abs(twice / 2)
    })
  }
  return { area: area / (GRID * GRID), outline: outline / GRID }
}

function boxOf(shape: MultiPolygon): [number, number, number, number] {
  const xs = shape.flatMap((polygon) => polygon[0].map((p) => p[0] / GRID))
  const zs = shape.flatMap((polygon) => polygon[0].map((p) => p[1] / GRID))
  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]
}

/** Each part's horizontal triangles merged per facing and height (to half a millimetre). */
function bands(parts: readonly FitPart[]): Band[] {
  const out: Band[] = []
  for (const part of parts) {
    const groups = new Map<string, Flat[]>()
    for (const flat of flats(part)) {
      const id = `${flat.up ? 'u' : 'd'}${Math.round(flat.y * 2000)}`
      groups.set(id, [...(groups.get(id) ?? []), flat])
    }
    for (const group of groups.values()) {
      const polygons: Polygon[] = group.map((f) => [ring([f.a, f.b, f.c])])
      let shape: MultiPolygon
      try {
        shape = polygonClipping.union(polygons[0], ...polygons.slice(1))
      } catch {
        continue
      }
      if (!shape.length) continue
      out.push({ key: part.key, y: group.reduce((sum, f) => sum + f.y, 0) / group.length, up: group[0].up, shape, box: boxOf(shape) })
    }
  }
  return out
}

/** A wall's footprint as rectangles, one per piece of its line, the first and last carried past its ends by its reach. */
function footprint(wall: FitWall): Polygon[] {
  const reach = Math.max(wall.left, wall.right)
  const all = pieces(wall.points)
  return all.map((piece, i) => {
    const back = i === 0 ? reach : 0
    const on = piece.length + (i === all.length - 1 ? reach : 0)
    const at = (t: number, side: number) => ({ x: piece.p.x + piece.u.x * t + piece.n.x * side, z: piece.p.z + piece.u.z * t + piece.n.z * side })
    return [ring([at(-back, wall.left), at(on, wall.left), at(on, -wall.right), at(-back, -wall.right)])]
  })
}

/** The walls a surface at height y is hidden in, or rests on, or carries (within PLANE of their bottom or top). */
const wallsAt = (walls: readonly FitWall[], y: number) => walls.filter((w) => w.bottom - FIT.PLANE <= y && y <= w.top + FIT.PLANE)

const overlap = (p: Band['box'], q: Band['box'], pad = 0) => p[0] <= q[2] + pad && q[0] <= p[2] + pad && p[1] <= q[3] + pad && q[1] <= p[3] + pad

function sharedPlanes(all: readonly Band[], walls: readonly FitWall[]): SharedPlane[] {
  const out: SharedPlane[] = []
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const [p, q] = [all[i], all[j]]
      if (p.key === q.key || p.up !== q.up || Math.abs(p.y - q.y) > FIT.PLANE || !overlap(p.box, q.box)) continue
      let shared: MultiPolygon
      try {
        shared = polygonClipping.intersection(p.shape, q.shape)
        const y = (p.y + q.y) / 2
        const masks: Geom[] = wallsAt(walls, y).flatMap(footprint)
        // Hidden too where another part's surface facing the same way lies just in front of it (a ceiling 4 mm under
        // a slab's underside, a finish patch on a slab's top).
        const front = p.up ? (o: Band) => o.y > y + FIT.PLANE && o.y <= y + FIT.COVER : (o: Band) => o.y < y - FIT.PLANE && o.y >= y - FIT.COVER
        masks.push(...all.filter((o) => o.up === p.up && o.key !== p.key && o.key !== q.key && front(o) && overlap(o.box, p.box)).map((o) => o.shape))
        // v42 (R1): and where any part's surface facing the other way lies in that plane, one of the two's own
        // included: they rest on (or hang from) that body, which hides them (a balcony pad's underside and a railing's
        // feet on the balcony's own slab top).
        masks.push(...all.filter((o) => o.up !== p.up && Math.abs(o.y - y) <= FIT.PLANE && overlap(o.box, p.box)).map((o) => o.shape))
        if (shared.length && masks.length) shared = polygonClipping.difference(shared, ...masks)
      } catch {
        continue
      }
      const { area, outline } = measure(shared)
      if (area < FIT.AREA) continue
      const box = boxOf(shared).map((v) => Math.round(v * 1000) / 1000) as SharedPlane['box']
      out.push({ a: p.key, b: q.key, y: Math.round(((p.y + q.y) / 2) * 10000) / 10000, facing: p.up ? 'up' : 'down', area, width: outline > 0 ? (2 * area) / outline : 0, box })
    }
  }
  return out
}

/** Even-odd: inside the MultiPolygon (in grid units). */
function inside(shape: MultiPolygon, x: number, z: number): boolean {
  // Each polygon on its own (its holes by crossing count), so polygons that overlap (walls' footprints at a junction)
  // never cancel each other out.
  return shape.some((polygon) => {
    let hit = false
    for (const r of polygon) {
      for (let k = 0, m = r.length - 1; k < r.length; m = k++) {
        const [xi, zi] = r[k]
        const [xj, zj] = r[m]
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit
      }
    }
    return hit
  })
}

const inBox = (box: Band['box'], p: Vec2) => p.x >= box[0] && p.x <= box[2] && p.z >= box[1] && p.z <= box[3]

function gaps(all: readonly Band[], walls: readonly FitWall[]): PartGap[] {
  const tops = all.filter((band) => band.up)
  const found = new Map<string, PartGap>()
  for (const band of tops) {
    const others = tops.filter((o) => o.key !== band.key && Math.abs(o.y - band.y) <= FIT.GAP_LEVEL && overlap(o.box, band.box, FIT.GAP_REACH))
    if (!others.length) continue
    const masks: MultiPolygon = wallsAt(walls, band.y).flatMap(footprint)
    const covered = (p: Vec2) => {
      const [x, z] = [p.x * GRID, p.z * GRID]
      return tops.some((o) => Math.abs(o.y - band.y) <= FIT.GAP_LEVEL && inBox(o.box, p) && inside(o.shape, x, z))
    }
    const walled = (p: Vec2) => inside(masks, p.x * GRID, p.z * GRID)
    for (const polygon of band.shape) {
      for (const r of polygon) {
        for (let k = 0; k < r.length - 1; k++) {
          const a = { x: r[k][0] / GRID, z: r[k][1] / GRID }
          const b = { x: r[k + 1][0] / GRID, z: r[k + 1][1] / GRID }
          const length = Math.hypot(b.x - a.x, b.z - a.z)
          if (length < 1e-6) continue
          const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
          for (let t = FIT.ALONG / 2; t < length; t += FIT.ALONG) {
            const m = { x: a.x + u.x * t, z: a.z + u.z * t }
            // Out of the band: the side a point 2 mm off is not in it.
            const left = { x: u.z, z: -u.x }
            const probe = (d: number, s: number) => ({ x: m.x + left.x * d * s, z: m.z + left.z * d * s })
            const out = inside(band.shape, probe(0.002, 1).x * GRID, probe(0.002, 1).z * GRID) ? -1 : 1
            if (covered(probe(0.002, out))) continue
            for (let d = 0.004; d <= FIT.GAP_REACH + 1e-9; d += 0.002) {
              const p = probe(d, out)
              if (walled(p)) break
              const hit = others.find((o) => inBox(o.box, p) && inside(o.shape, p.x * GRID, p.z * GRID))
              if (!hit) continue
              const id = `${band.key}|${hit.key}|${band.y.toFixed(3)}`
              const at = { x: Math.round(m.x * 1000) / 1000, z: Math.round(m.z * 1000) / 1000 }
              const gap = found.get(id) ?? { a: band.key, b: hit.key, y: Math.round(band.y * 1000) / 1000, min: d, max: d, length: 0, at }
              gap.min = Math.min(gap.min, d)
              gap.max = Math.max(gap.max, d)
              gap.length += FIT.ALONG
              found.set(id, gap)
              break
            }
          }
        }
      }
    }
  }
  return [...found.values()]
}

// ---- the check -------------------------------------------------------------------------------------------------

/** Every finding for these parts and walls (pure). */
export function fitCheck(parts: readonly FitPart[], given: readonly FitWall[], railings: readonly FitRailing[] = [], outlines: readonly FitOutline[] = []): FitReport {
  const others = parts.filter((part) => !part.key.startsWith('wall:'))
  // v42 (F6): where a wall's ends reach, as drawn (not as the code that draws them decides).
  const drawn = new Map(parts.filter((part) => part.key.startsWith('wall:')).map((part) => [part.key.slice(5), part.triangles]))
  const walls = given.map((wall) => (wall.ends || !drawn.has(wall.id) ? wall : { ...wall, ends: drawnEnds(wall, drawn.get(wall.id)!) }))
  // A ceiling hangs under a slab: it rests on no wall.
  const downs = others
    .filter((part) => !part.key.endsWith(':ceiling'))
    .flatMap((part) => flats(part).filter((f) => !f.up).map((flat) => ({ key: part.key, flat })))
  const ledges: Ledge[] = []
  const nearMisses: NearMiss[] = []
  for (const wall of walls) {
    const resting = downs.filter(({ flat }) => Math.abs(flat.y - wall.top) <= FIT.REST)
    if (!resting.length) continue
    const found = wallFindings(wall, resting)
    ledges.push(...found.ledges)
    nearMisses.push(...found.nearMisses)
  }
  const all = bands(others)
  const misfits = railings.flatMap((railing) => {
    const part = parts.find((p) => p.key === `railing:${railing.id}`)
    return part ? railingMisfits(railing, part, walls, others.filter((o) => !o.key.startsWith('railing:'))) : []
  })
  return { ledges, nearMisses, sharedPlanes: sharedPlanes(all, walls), gaps: gaps(all, walls), railings: misfits, steps: fitSteps(outlines) }
}

// ---- railings (v42 R1) -------------------------------------------------------------------------------------------

/** a railing's run on a wall's line: this close to it and within this turn (the slab's ALONG_TURN, a sine) */
const RAIL_ON_LINE = 0.02
const RAIL_ALONG = 0.05
/** a side of a solid railing's body short of a face by more than this */
const RAIL_SHORT = 0.001

/** The railing's body on the plan: its upward triangles, as rings (polygon-clipping's union). */
function footprintOf(part: FitPart): Vec2[][] {
  const tris = flats(part).filter((f) => f.up).map((f): Polygon => [[[f.a.x, f.a.z], [f.b.x, f.b.z], [f.c.x, f.c.z], [f.a.x, f.a.z]]])
  if (!tris.length) return []
  const union = polygonClipping.union(tris[0], ...tris.slice(1))
  return union.flatMap((polygon) => polygon.map((ring) => ring.map(([x, z]) => ({ x, z }))))
}

/** Where the line p + t·n is inside the rings: the stretch holding t = 0, or null. Even-odd. */
function stretchAt(rings: readonly Vec2[][], p: Vec2, n: Vec2): [number, number] | null {
  const ts: number[] = []
  for (const ring of rings) {
    for (let i = 0; i < ring.length - 1; i++) {
      const [a, b] = [ring[i], ring[i + 1]]
      const ex = b.x - a.x, ez = b.z - a.z
      const den = n.x * ez - n.z * ex
      if (Math.abs(den) < 1e-12) continue
      const t = ((a.x - p.x) * ez - (a.z - p.z) * ex) / den
      const u = ((a.x - p.x) * n.z - (a.z - p.z) * n.x) / den
      if (u >= -1e-9 && u <= 1 + 1e-9) ts.push(t)
    }
  }
  ts.sort((m, k) => m - k)
  const unique = ts.filter((t, i) => i === 0 || t - ts[i - 1] > 1e-9)
  for (let i = 0; i + 1 < unique.length; i += 2) if (unique[i] <= 1e-6 && unique[i + 1] >= -1e-6) return [unique[i], unique[i + 1]]
  return null
}

/** How far q lies outside the rings (0 inside or on them). */
function outsideBy(rings: readonly Vec2[][], q: Vec2): number {
  let inside = false
  let nearest = Infinity
  for (const ring of rings) {
    for (let i = 0; i < ring.length - 1; i++) {
      const [a, b] = [ring[i], ring[i + 1]]
      if (a.z > q.z !== b.z > q.z && q.x < ((b.x - a.x) * (q.z - a.z)) / (b.z - a.z) + a.x) inside = !inside
      const ex = b.x - a.x, ez = b.z - a.z
      const t = Math.max(0, Math.min(1, ((q.x - a.x) * ex + (q.z - a.z) * ez) / (ex * ex + ez * ez || 1)))
      nearest = Math.min(nearest, Math.hypot(q.x - a.x - ex * t, q.z - a.z - ez * t))
    }
  }
  return inside ? 0 : nearest
}

/** The crossing of the lines p + s·u and q + t·v, or null when they run (nearly) parallel. */
function meet(p: Vec2, u: Vec2, q: Vec2, v: Vec2): Vec2 | null {
  const den = u.x * v.z - u.z * v.x
  if (Math.abs(den) < 1e-9) return null
  const s = ((q.x - p.x) * v.z - (q.z - p.z) * v.x) / den
  return { x: p.x + u.x * s, z: p.z + u.z * s }
}

interface Seg {
  wall: FitWall
  a: Vec2
  u: Vec2
  length: number
}

const segsOf = (wall: FitWall): Seg[] =>
  wall.points.slice(1).flatMap((b, i) => {
    const a = wall.points[i]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    return length < 1e-9 ? [] : [{ wall, a, u: { x: (b.x - a.x) / length, z: (b.z - a.z) / length }, length }]
  })

/** v42 (R1): where a solid railing's body is out of line with the walls and the slab under it, and the walls its ends meet. */
export function railingMisfits(railing: FitRailing, part: FitPart, walls: readonly FitWall[], others: readonly FitPart[] = []): RailingMisfit[] {
  const rings = footprintOf(part)
  if (!rings.length) return []
  let foot = Infinity
  for (let i = 1; i < part.triangles.length; i += 3) foot = Math.min(foot, part.triangles[i])
  const under = walls.filter((w) => w.top <= foot + 0.01 && w.top >= foot - 0.3).flatMap(segsOf)
  const level = walls.filter((w) => w.bottom <= foot + 0.01 && w.top > foot + 0.5).flatMap(segsOf)
  // What it stands on: the tops at its foot of the parts near it, as one plan.
  const [x0, z0, x1, z1] = pointsBox(railing.nodes, 0.5)
  // Each part's own plan, so that one beside it (a slab's corner tab) never counts where it does not reach.
  const groundParts = others.flatMap((o) => {
    const tops = flats(o).filter((f) => f.up && Math.abs(f.y - foot) <= 0.01 && f.box[2] >= x0 && f.box[0] <= x1 && f.box[3] >= z0 && f.box[1] <= z1)
    return tops.length ? [footprintOf({ key: '', triangles: tops.flatMap((f) => [f.a.x, f.y, f.a.z, f.b.x, f.y, f.b.z, f.c.x, f.y, f.c.z]) })] : []
  })
  /** Inside a wall of its own level a station is hidden: the body stops on the wall's face there. */
  const inWall = (p: Vec2) =>
    level.some((seg) => {
      const t = (p.x - seg.a.x) * seg.u.x + (p.z - seg.a.z) * seg.u.z
      const off = (p.x - seg.a.x) * seg.u.z - (p.z - seg.a.z) * seg.u.x
      return t >= 0 && t <= seg.length && off <= seg.wall.left + 1e-6 && -off <= seg.wall.right + 1e-6
    })
  // A railing whose last point is its first closes on itself: that point is a corner like the others.
  const closed = railing.nodes.length > 3 && Math.hypot(railing.nodes[0].x - railing.nodes.at(-1)!.x, railing.nodes[0].z - railing.nodes.at(-1)!.z) < 1e-6
  const out: RailingMisfit[] = []
  const runs = railing.nodes.slice(1).map((b, i) => [railing.nodes[i], b] as const)
  const dirs = runs.map(([a, b]) => {
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    return length < 1e-9 ? null : { x: (b.x - a.x) / length, z: (b.z - a.z) / length, length }
  })
  // The wall segment below each run lies on: within half the wall (and 1 cm) of its line, along it.
  const onWall = runs.map(([a, b], r) => {
    const u = dirs[r]
    if (!u) return null
    return (
      under.find((seg) => {
        // Over its body: between its faces (as they are, an offset wall's too) and a centimetre past either.
        const over = (q: Vec2) => {
          const off = (q.x - seg.a.x) * seg.u.z - (q.z - seg.a.z) * seg.u.x
          return off <= seg.wall.left + 0.01 && off >= -seg.wall.right - 0.01
        }
        const t = (q: Vec2) => (q.x - seg.a.x) * seg.u.x + (q.z - seg.a.z) * seg.u.z
        const overlap = Math.min(seg.length, Math.max(t(a), t(b))) - Math.max(0, Math.min(t(a), t(b)))
        return over(a) && over(b) && Math.abs(u.x * seg.u.z - u.z * seg.u.x) <= RAIL_ALONG && overlap > FIT.ALONG
      }) ?? null
    )
  })
  /** The run's stations: every ALONG, clear of an inner corner by the body's reach (the corner check covers that). */
  const stations = (r: number, axisA: Vec2, axisU: Vec2, s0: number, s1: number, clearLo: boolean, clearHi: boolean, clear: number) => {
    const list: { s: number; p: Vec2 }[] = []
    for (let s = s0 + (clearLo ? clear : FIT.ALONG / 2); s < s1 - (clearHi ? clear : 0); s += FIT.ALONG) list.push({ s, p: { x: axisA.x + axisU.x * s, z: axisA.z + axisU.z * s } })
    void r
    return list
  }
  const record = (open: Record<string, RailingMisfit | null>, key: string, kind: RailingMisfit['kind'] | null, make: () => RailingMisfit, s: number, by: number) => {
    const current = open[key]
    if (kind && current && current.kind === kind) {
      current.to = s
      current.by = Math.max(current.by, by)
    } else if (kind) {
      open[key] = make()
      out.push(open[key]!)
    } else open[key] = null
  }
  runs.forEach(([a, b], r) => {
    const u = dirs[r]
    if (!u) return
    const inner = (end: 0 | 1) => closed || (end === 0 ? r > 0 : r < runs.length - 1)
    const seg = onWall[r]
    const open: Record<string, RailingMisfit | null> = {}
    if (seg) {
      // Over a wall: each side of the body against that wall's face.
      const along = (q: Vec2) => (q.x - seg.a.x) * seg.u.x + (q.z - seg.a.z) * seg.u.z
      const [lo, hi] = along(a) <= along(b) ? ([a, 0] as const) : ([b, 1] as const)
      const loEnd = lo === a ? 0 : 1
      void hi
      const left = { x: seg.u.z, z: -seg.u.x }
      const clear = Math.max(seg.wall.left, seg.wall.right) * 2 + FIT.ALONG
      const s0 = Math.max(0, Math.min(along(a), along(b)))
      const s1 = Math.min(seg.length, Math.max(along(a), along(b)))
      for (const { s, p } of stations(r, seg.a, seg.u, s0, s1, inner(loEnd as 0 | 1), inner((1 - loEnd) as 0 | 1), clear)) {
        if (inWall(p)) continue
        const hold = stretchAt(rings, p, left)
        const reach = { left: hold ? hold[1] : 0, right: hold ? -hold[0] : 0 }
        for (const side of ['left', 'right'] as const) {
          const off = reach[side] - (side === 'left' ? seg.wall.left : seg.wall.right)
          const kind = off > FIT.PROUD ? 'proud' : off < -RAIL_SHORT ? 'short' : null
          record(open, side, kind, () => ({ railing: railing.id, wall: seg.wall.id, kind: kind!, side, from: s, to: s, by: Math.abs(off), at: p }), s, Math.abs(off))
        }
      }
      return
    }
    if (!groundParts.length) return
    // Along an edge of what it stands on: its outer side against that edge.
    const left = { x: u.z, z: -u.x }
    for (const { s, p } of stations(r, a, u, 0, u.length, inner(0), inner(1), PARAPET_REACH)) {
      if (inWall(p)) continue
      const rail = stretchAt(rings, p, left)
      const holding = groundParts.flatMap((part) => stretchAt(part, p, left) ?? [])
      if (!rail || !holding.length) continue
      const slab = [Math.min(...holding.filter((_, k) => k % 2 === 0)), Math.max(...holding.filter((_, k) => k % 2 === 1))]
      // The slab's nearer edge across the run is the one the railing stands on, if the railing reaches near it.
      const side = slab[1] <= -slab[0] ? 'left' : 'right'
      const slabReach = side === 'left' ? slab[1] : -slab[0]
      const railReach = side === 'left' ? rail[1] : -rail[0]
      if (slabReach > railReach + 0.3) continue
      const off = railReach - slabReach
      const kind = off > FIT.PROUD ? 'proud' : off < -RAIL_SHORT ? 'short' : null
      record(open, side, kind, () => ({ railing: railing.id, wall: '', kind: kind!, side, from: s, to: s, by: Math.abs(off), at: p }), s, Math.abs(off))
    }
  })
  // Corners: the crossing of the body's own outer sides, measured beside the corner on each run, is covered.
  for (let i = 1; i < railing.nodes.length - (closed ? 0 : 1); i++) {
    const [m, n] = [dirs[i - 1], dirs[i % dirs.length]]
    if (!m || !n) continue
    const turn = m.x * n.z - m.z * n.x
    if (Math.abs(turn) < Math.sin(Math.PI / 180)) continue
    const node = railing.nodes[i]
    // The outer side: away from the turn (left of the runs when turning right).
    const sign = turn > 0 ? 1 : -1
    const side = (u: Vec2, at: Vec2) => {
      const nrm = { x: u.z * sign, z: -u.x * sign }
      const hold = stretchAt(rings, at, nrm)
      return hold ? { x: at.x + nrm.x * hold[1], z: at.z + nrm.z * hold[1] } : null
    }
    const back = Math.min(PARAPET_REACH, m.length / 2)
    const ahead = Math.min(PARAPET_REACH, n.length / 2)
    const pm = side(m, { x: node.x - m.x * back, z: node.z - m.z * back })
    const pn = side(n, { x: node.x + n.x * ahead, z: node.z + n.z * ahead })
    if (!pm || !pn) continue
    const corner = meet(pm, m, pn, n)
    if (!corner || Math.hypot(corner.x - node.x, corner.z - node.z) > 1) continue
    const by = outsideBy(rings, corner)
    if (by > RAIL_SHORT) out.push({ railing: railing.id, wall: onWall[i]?.wall.id ?? '', kind: 'notch', by, at: corner })
  }
  // Gaps: an end meeting a wall of its own level reaches that wall's near face.
  for (const end of [0, railing.nodes.length - 1]) {
    const run = end === 0 ? runs[0] : runs.at(-1)
    if (!run) continue
    const [p, q] = end === 0 ? [run[0], run[1]] : [run[1], run[0]]
    const length = Math.hypot(q.x - p.x, q.z - p.z)
    if (length < 1e-9) continue
    // Pointing out of the railing, past its end.
    const out_ = { x: (p.x - q.x) / length, z: (p.z - q.z) / length }
    for (const seg of level) {
      const offLine = (p.x - seg.a.x) * seg.u.z - (p.z - seg.a.z) * seg.u.x
      const half = Math.max(seg.wall.left, seg.wall.right)
      const t = (p.x - seg.a.x) * seg.u.x + (p.z - seg.a.z) * seg.u.z
      if (Math.abs(offLine) > half + RAIL_ON_LINE || t < -half || t > seg.length + half) continue
      if (Math.abs(out_.x * seg.u.z - out_.z * seg.u.x) <= RAIL_ALONG) continue
      // The near face: the wall's face on the railing's side of its line.
      const towards = out_.x * seg.u.z - out_.z * seg.u.x
      const face = towards > 0 ? -seg.wall.right : seg.wall.left
      const facePoint = { x: seg.a.x + seg.u.z * face, z: seg.a.z - seg.u.x * face }
      const hit = meet(p, out_, facePoint, seg.u)
      if (!hit) continue
      const toFace = (hit.x - p.x) * out_.x + (hit.z - p.z) * out_.z
      // Along the end run from its middle (inside a solid body), to where the body ends past or short of p.
      const middle = { x: p.x - (out_.x * length) / 2, z: p.z - (out_.z * length) / 2 }
      const hold = stretchAt(rings, middle, out_)
      if (!hold) continue
      const bodyEnd = hold[1] - length / 2
      const by = toFace - bodyEnd
      if (by > RAIL_SHORT) out.push({ railing: railing.id, wall: seg.wall.id, kind: 'gap', by, at: p })
    }
  }
  return out
}

/** a solid railing's body reaches at most this far from its line (a thick wall's half and a margin) */
const PARAPET_REACH = 0.3

/** The points' bounds grown by `margin`: [x0, z0, x1, z1]. */
function pointsBox(points: readonly Vec2[], margin: number): [number, number, number, number] {
  const xs = points.map((p) => p.x)
  const zs = points.map((p) => p.z)
  return [Math.min(...xs) - margin, Math.min(...zs) - margin, Math.max(...xs) + margin, Math.max(...zs) + margin]
}

// ---- in the page -----------------------------------------------------------------------------------------------

/** What a mesh stands for: the nearest pick data up its parents, as a part key; null for scenery and helpers. */
function partKey(object: Object3D): string | null {
  for (let p: Object3D | null = object; p; p = p.parent) {
    const data = p.userData as { scenery?: boolean; pick?: { selection?: { kind: string; id: string }; room?: { levelId: string; id: string }; part?: string } }
    if (data.scenery) return null
    const pick = data.pick
    if (pick?.selection) return FITTED.includes(pick.selection.kind) ? `${pick.selection.kind}:${pick.selection.id}` : null
    // A room by its level and a short hash of its id (which lists every wall), and the part of it (floor, ceiling;
    // none for a slab, which carries two).
    if (pick?.room) return `room:${pick.room.levelId.slice(0, 8)}:${hash(pick.room.id)}:${pick.part ?? ''}`
  }
  return null
}

/** Eight hex digits standing for a string (FNV-1a), so two rooms never share a name in a report. */
function hash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(16).padStart(8, '0')
}

/** The kinds of part the check reads: what rests on walls and on each other. Furniture, openings and the rest are not fitted. */
const FITTED = ['wall', 'floor', 'roof', 'railing']

const shown = (object: Object3D) => {
  for (let p: Object3D | null = object; p; p = p.parent) if (!p.visible) return false
  return true
}

/**
 * Every shown, picked mesh of the scene as parts (line meshes left out). v42 (R1): an instanced mesh counts once per
 * instance (railings draw so), each in its own place.
 */
export function sceneParts(scene: Object3D): FitPart[] {
  const byKey = new Map<string, number[]>()
  scene.updateMatrixWorld(true)
  scene.traverse((object) => {
    const mesh = object as Object3D & {
      isMesh?: boolean
      isInstancedMesh?: boolean
      count?: number
      instanceMatrix?: { array: ArrayLike<number> }
      geometry?: import('three').BufferGeometry
    }
    if (!mesh.isMesh || !mesh.geometry || !shown(mesh)) return
    if (/Line/.test(mesh.geometry.type) || mesh.geometry.type === 'InstancedBufferGeometry') return
    const key = partKey(mesh)
    if (!key) return
    const position = mesh.geometry.getAttribute('position')
    if (!position) return
    const index = mesh.geometry.getIndex()
    const w = mesh.matrixWorld.elements
    const out = byKey.get(key) ?? []
    const count = index ? index.count : position.count
    const instances = mesh.isInstancedMesh && mesh.instanceMatrix ? (mesh.count ?? 0) : 1
    for (let n = 0; n < instances; n++) {
      // The world matrix, times the instance's own for an instanced mesh (both column-major).
      const e = mesh.isInstancedMesh && mesh.instanceMatrix ? multiply(w, mesh.instanceMatrix.array, n * 16) : w
      for (let k = 0; k < count; k++) {
        const i = index ? index.getX(k) : k
        const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
        out.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14])
      }
    }
    byKey.set(key, out)
  })
  return [...byKey].map(([key, triangles]) => ({ key, triangles }))
}

/** v43 (J1): what sceneFaces read, counted, so that no seam found can be told from nothing read. */
export interface SceneFaces {
  faces: FitFace[]
  /** faces: one per part and paint; textured: of those, the ones drawn with a pattern; standIns: drawn flat in a
   * texture's mean colour while its maps are on the way (no pattern yet) */
  read: { faces: number; textured: number; standIns: number; parts: Record<string, number> }
}

interface Painted {
  color?: { getHexString(): string }
  roughness?: number
  metalness?: number
  transparent?: boolean
  opacity?: number
  transmission?: number
  map?: PatternMap | null
  normalMap?: PatternMap | null
  userData: Record<string, unknown>
}
interface PatternMap {
  source: { uuid: string }
  matrix: { elements: ArrayLike<number> }
  matrixAutoUpdate: boolean
  updateMatrix(): void
}

/**
 * v43 (J1): every shown, picked mesh of the scene as faces, one per part and paint (sceneParts' meshes; a mesh drawing
 * several materials by group, each group with its own). The paint is what the look draws: colour, roughness,
 * metalness and the pattern's image (the colour map, else the normal map); a texture's stand-ins (`standIns`: flat in
 * its mean colour) draw no pattern. The texture place, in tiles, is the mesh's uv through the catalog's turn and scale
 * where WebGPU draws a catalog texture (its userData), then the pattern's own uv matrix (repeat, turn, offset), as both
 * renderers draw it.
 */
/** v43: a material drawn see-through (glass, water): what is behind it shows. */
const seeThrough = (material: Painted) => (!!material.transparent && (material.opacity ?? 1) < 1) || (material.transmission ?? 0) > 0

export function sceneFaces(scene: Object3D, standIns: readonly object[]): SceneFaces {
  const byPaint = new Map<string, FitFace & { triangles: number[]; texture: number[] | null; standIn: boolean }>()
  scene.updateMatrixWorld(true)
  scene.traverse((object) => {
    const mesh = object as Object3D & {
      isMesh?: boolean
      isInstancedMesh?: boolean
      count?: number
      instanceMatrix?: { array: ArrayLike<number> }
      geometry?: import('three').BufferGeometry
      material?: Painted | Painted[]
    }
    if (!mesh.isMesh || !mesh.geometry || !mesh.material || !shown(mesh)) return
    if (/Line/.test(mesh.geometry.type) || mesh.geometry.type === 'InstancedBufferGeometry') return
    const key = partKey(mesh)
    if (!key) return
    const geometry = mesh.geometry
    const position = geometry.getAttribute('position')
    if (!position) return
    const uv = geometry.getAttribute('uv')
    const index = geometry.getIndex()
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const ranges =
      Array.isArray(mesh.material) && geometry.groups.length
        ? geometry.groups.map((g) => ({ start: g.start, count: g.count, material: materials[g.materialIndex ?? 0] }))
        : [{ start: 0, count: index ? index.count : position.count, material: materials[0] }]
    const w = mesh.matrixWorld.elements
    const instances = mesh.isInstancedMesh && mesh.instanceMatrix ? (mesh.count ?? 0) : 1
    for (const range of ranges) {
      const material = range.material
      if (!material) continue
      const map = material.map ?? null
      const standIn = !!map && standIns.includes(map)
      const pattern = standIn ? null : (map ?? material.normalMap ?? null)
      const paint = `${material.color?.getHexString() ?? ''}|${+(material.roughness ?? 0).toFixed(3)}|${+(material.metalness ?? 0).toFixed(3)}|${pattern?.source.uuid ?? ''}`
      const textured = !!pattern && !!uv
      const clear = seeThrough(material)
      const id = `${key}|${paint}|${textured}|${clear}`
      let face = byPaint.get(id)
      if (!face) byPaint.set(id, (face = { key, paint, triangles: [], texture: textured ? [] : null, standIn, seeThrough: clear }))
      // The catalog's turn and scale (WebGPU, catalogNodes), then the pattern's uv matrix (three's, column-major).
      const data = material.userData
      const turned = data[CATALOG_SHOWN] && typeof data[UV_KEYS.sx] === 'number'
      const [sx, sy, cos, sin] = turned ? [UV_KEYS.sx, UV_KEYS.sy, UV_KEYS.cos, UV_KEYS.sin].map((k) => data[k] as number) : [1, 1, 1, 0]
      if (pattern?.matrixAutoUpdate) pattern.updateMatrix()
      const e = pattern?.matrix.elements
      const end = Math.min(range.start + range.count, index ? index.count : position.count)
      for (let n = 0; n < instances; n++) {
        const m = mesh.isInstancedMesh && mesh.instanceMatrix ? multiply(w, mesh.instanceMatrix.array, n * 16) : w
        for (let k = range.start; k < end; k++) {
          const i = index ? index.getX(k) : k
          const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
          face.triangles.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14])
          if (face.texture && uv && e) {
            const [u0, v0] = [uv.getX(i), uv.getY(i)]
            const [u, v] = [sx * (cos * u0 + sin * v0), sy * (cos * v0 - sin * u0)]
            face.texture.push(e[0] * u + e[3] * v + e[6], e[1] * u + e[4] * v + e[7])
          }
        }
      }
    }
  })
  const faces = [...byPaint.values()]
  // Parts read, by kind (a part drawn in several paints once).
  const parts: Record<string, number> = {}
  for (const key of new Set(faces.map((f) => f.key))) parts[key.split(':')[0]] = (parts[key.split(':')[0]] ?? 0) + 1
  return {
    faces: faces.map(({ key, paint, triangles, texture, seeThrough }) => ({ key, paint, triangles, texture, seeThrough })),
    read: { faces: faces.length, textured: faces.filter((f) => f.texture).length, standIns: faces.filter((f) => f.standIn).length, parts },
  }
}

/** a × b for two column-major 4 × 4 matrices, b read from `offset` in its array. */
function multiply(a: ArrayLike<number>, b: ArrayLike<number>, offset: number): number[] {
  const out = new Array<number>(16)
  for (let col = 0; col < 4; col++)
    for (let row = 0; row < 4; row++) {
      let sum = 0
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[offset + col * 4 + k]
      out[col * 4 + row] = sum
    }
  return out
}

/** The doc's solid railings as the check reads them (v42 R1; the other kinds have no faces to line up). */
export function docRailings(doc: HouseDoc): FitRailing[] {
  return Object.values(doc.railings)
    .filter((railing) => railing.kind === 'solid' && !railing.hidden)
    .map((railing) => ({ id: railing.id, nodes: railing.nodes }))
}

/** The doc's walls as the check reads them. */
export async function docWalls(doc: HouseDoc): Promise<FitWall[]> {
  const [{ polyline }, { wallSides }, { levelBase, wallTop }, { standingOf }] = await Promise.all([
    import('../features/walls/arc'),
    import('../core/wallFaces'),
    import('../core/levels'),
    import('../features/openings/runs'),
  ])
  // v44 (D4): where each window running up through a floor leaves the tops of the walls of the storey below it.
  const open = new Map<string, [number, number][]>()
  for (const opening of Object.values(doc.openings)) {
    const { carriers } = standingOf(doc, opening)
    for (const upper of new Set(carriers.filter((c) => c.storey > 0).map((c) => c.storey))) {
      for (const c of carriers.filter((k) => k.storey === upper - 1)) open.set(c.wall.id, [...(open.get(c.wall.id) ?? []), [c.from, c.to]])
    }
  }
  return Object.values(doc.walls).map((wall) => {
    const bottom = levelBase(doc, wall.levelId)
    const sides = wallSides(wall)
    const spans = open.get(wall.id)
    return { id: wall.id, points: polyline(wall), left: sides.left, right: sides.right, bottom, top: bottom + wallTop(doc, wall), ...(spans ? { open: spans } : {}) }
  })
}

/**
 * Runs the check on the house on screen: shows every level (the top one active), waits for it to draw, reads the scene,
 * puts the active level back. Logs each kind of finding as a table and returns the report.
 */
export async function runFitCheck(): Promise<
  FitReport & { seams: FitSeam[]; read: SceneFaces['read'] & { shown: Record<string, number> }; counts: Record<string, number> }
> {
  const { useHouse } = await import('../core/store')
  const { useUI } = await import('../core/ui')
  const url = performance.getEntriesByType('resource').map((entry) => entry.name).find((name) => name.includes('@react-three_fiber.js'))
  if (!url) throw new Error('No R3F module loaded in this page')
  const fiber = (await import(/* @vite-ignore */ url)) as { _roots: Map<unknown, { store: { getState: () => { scene: Object3D } } }> }
  const store = [...fiber._roots.values()][0].store
  const doc = useHouse.getState().doc
  const was = useUI.getState().activeLevelId
  // v43: every level shown and the roofs on (the cutaway as the house opens), put back after.
  const cutaway = useUI.getState().cutaway
  useUI.getState().setActiveLevel(doc.levels.at(-1)!.id)
  useUI.getState().setCutaway('up')
  await new Promise((resolve) => setTimeout(resolve, 600))
  const scene = store.getState().scene
  const parts = sceneParts(scene)
  // v43 (J1): the faces with their paint, a texture's stand-ins drawing no pattern.
  const { catalogStandIns } = await import('../features/catalog/catalogMaps')
  const standIns = catalogStandIns()
  const { faces, read } = sceneFaces(scene, [standIns.colour, standIns.normal, standIns.rough])
  // v43 (J2): where the closed runs the shown meshes were laid by start again.
  const breaks: FitBreak[] = []
  scene.traverseVisible((object) => {
    const mesh = object as Mesh
    const part = mesh.isMesh ? partKey(mesh) : null
    if (part) breaks.push(...((mesh.geometry?.userData?.runBreaks as RunBreak[] | undefined) ?? []).map((at) => ({ ...at, part })))
  })
  useUI.getState().setActiveLevel(was)
  useUI.getState().setCutaway(cutaway)
  // What the doc has shown, by kind, against what was read: a kind missing from the scene says so.
  const { isHidden } = await import('../core/lockFlags')
  const shown = {
    wall: Object.values(doc.walls).filter((w) => !isHidden(doc, 'wall', w)).length,
    floor: Object.values(doc.floors).filter((f) => !isHidden(doc, 'floor', f)).length,
    roof: Object.values(doc.roofs).filter((r) => !isHidden(doc, 'roof', r)).length,
    railing: Object.values(doc.railings).filter((r) => !isHidden(doc, 'railing', r)).length,
  }
  for (const [kind, count] of Object.entries(shown)) if ((read.parts[kind] ?? 0) < count) console.warn(`Fit check: ${count} ${kind}s shown in the doc, ${read.parts[kind] ?? 0} read`)
  const walls = await docWalls(doc)
  const report = fitCheck(parts, walls, docRailings(doc), docOutlines(doc))
  const seams = fitSeams(faces, walls, breaks)
  const counts = {
    ledges: report.ledges.length,
    nearMisses: report.nearMisses.length,
    sharedPlanes: report.sharedPlanes.length,
    gaps: report.gaps.length,
    railings: report.railings.length,
    steps: report.steps.length,
    proud: seams.filter((seam) => seam.kind === 'proud').length,
    flicker: seams.filter((seam) => seam.kind === 'flicker').length,
    pattern: seams.filter((seam) => seam.kind === 'pattern').length,
  }
  for (const rows of [...Object.values(report), seams]) if ((rows as unknown[]).length) console.table(rows)
  return { ...report, seams, read: { ...read, shown }, counts }
}
