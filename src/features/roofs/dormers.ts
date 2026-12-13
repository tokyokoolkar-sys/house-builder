// Dormers (SPEC v17 rule 12): a small structure standing out of a pitched roof's plane face, its front a window across
// the slope, its sides two cheeks, its own roof running back into the main roof. Everything here is worked out on the
// plan from the plane face under the dormer's front: which face that is, the dormer's footprint (where it cuts the
// main roof), whether it fits, and its parts in the house. Pure: Dormers draws them, meets.ts walks into them.
import { WALL_HEIGHT } from '../../core/constants'
import { pointInPolygon } from '../../core/geometry'
import type { Dormer, RoofShape, Vec2 } from '../../core/types'
import type { EdgeFace } from './edgeSupports'
import { planeOf, type SlopeFace } from './pitched'
import { roofPlaneFaces } from './roofGeometry'

/** A plane face of a roof: its plane (top = h + g·p), its slab's drop, the way down it on the plan, its outline in parts. */
export interface RoofFace {
  /** which plane of the roof it is (planeOf) */
  plane: number
  h: number
  g: Vec2
  drop: number
  /** unit, on the plan: the way the face falls */
  downslope: Vec2
  /** its outline on the plan, as the parts it is drawn in (a mansard's are split at the break) */
  polygons: Vec2[][]
}

/** closer than this (m) to an outline is on it */
const ON_EDGE = 1e-6
/** less than this (m²) of a footprint outside its face, or shared with another dormer's, is none */
const AREA_EPS = 1e-6
/** how far upslope of a dormer's front its face is read, so a front on the face's lower edge still finds it */
const NUDGE = 1e-4
/** a cheek, the front and the gable over it are this thick (m), inside the footprint */
export const DORMER_WALL = 0.1
/** the dormer's own roof slab, measured across its slope (m) */
export const DORMER_ROOF_THICKNESS = 0.06
/** what a dormer that does not fit is told */
export const DORMER_MISFIT = "A dormer doesn't fit there"

const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, z: a.z - b.z })
const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.z * b.z
const rad = (deg: number) => (deg * Math.PI) / 180

/** The roof's plane faces, each with all its parts; none for a flat roof or a cone. */
export function planeFaces(faces: readonly SlopeFace[] | null): RoofFace[] {
  const byPlane = new Map<number, RoofFace>()
  ;(faces ?? []).forEach((face, i) => {
    const plane = planeOf(face, i)
    const known = byPlane.get(plane)
    if (known) return void known.polygons.push(face.polygon)
    const tan = Math.hypot(face.g.x, face.g.z)
    const downslope = tan > 0 ? { x: -face.g.x / tan, z: -face.g.z / tan } : { x: 0, z: 0 }
    byPlane.set(plane, { plane, h: face.h, g: face.g, drop: face.drop, downslope, polygons: [face.polygon] })
  })
  return [...byPlane.values()]
}

/** The roof's plane faces in the house, on a level whose top is `top`; R2: on the walls' faces (pitchedEdgeFaces) when given. */
export const roofFaces = (roof: RoofShape, top = WALL_HEIGHT, faces?: readonly EdgeFace[]): RoofFace[] => planeFaces(roofPlaneFaces(roof, top, faces))

function segmentGap(p: Vec2, a: Vec2, b: Vec2): number {
  const d = sub(b, a)
  const length = dot(d, d)
  const t = length > 0 ? Math.max(0, Math.min(1, dot(sub(p, a), d) / length)) : 0
  return Math.hypot(p.x - a.x - d.x * t, p.z - a.z - d.z * t)
}

const onOutline = (p: Vec2, polygon: readonly Vec2[]) => polygon.some((a, i) => segmentGap(p, a, polygon[(i + 1) % polygon.length]) <= ON_EDGE)
/** On a face: inside one of its parts, or on its outline. */
const onFace = (face: RoofFace, p: Vec2) => face.polygons.some((polygon) => pointInPolygon(p, polygon) || onOutline(p, polygon))

/** The plane face under a plan point, or null: off the roof, or on a crease, where two faces meet. */
export function faceUnder(faces: readonly RoofFace[], p: Vec2): RoofFace | null {
  const under = faces.filter((face) => onFace(face, p))
  return under.length === 1 ? under[0] : null
}

/** The height of a face's top over a plan point. */
export const topOf = (face: Pick<RoofFace, 'h' | 'g'>, p: Vec2): number => face.h + face.g.x * p.x + face.g.z * p.z

/** What a dormer is on its face: its frame on the plan and in height, its footprint, and where its parts end. */
export interface DormerShape {
  face: RoofFace
  /** unit, on the plan: up the face, back from the front into the roof */
  back: Vec2
  /** unit, on the plan: along the front, to the dormer's left seen from outside */
  side: Vec2
  /** the front's foot: the main roof's top along the front line */
  foot: number
  /** the front's top: its eave */
  eave: number
  /** how far back the cheeks run before the main roof meets their top */
  cheekBack: number
  /** a gable's ridge: its height and how far back it runs to the main roof; a shed has none */
  ridge: { height: number; back: number } | null
  /** a shed's slope ends this far back, where it meets the main roof */
  shedBack: number | null
  /** on the plan: where the dormer stands, the hole it makes in the main roof */
  footprint: Vec2[]
}

/** A point `k` metres back from the front's middle and `s` along it. */
export const dormerPoint = (dormer: Pick<Dormer, 'at'>, shape: Pick<DormerShape, 'back' | 'side'>, k: number, s: number): Vec2 => ({
  x: dormer.at.x + shape.back.x * k + shape.side.x * s,
  z: dormer.at.z + shape.back.z * k + shape.side.z * s,
})

/**
 * The dormer on a face: its front faces down the face, level across it, `frontHeight` from its foot on the main roof
 * to its eave. A gable's two slopes rise at its pitch from the eaves to a level ridge running back until it meets the
 * main roof; a shed's one slope rises at its pitch from the front's top back until it meets it, so it must be shallower
 * than the face. Null when it never meets it (a flat face, or a shed as steep as its face).
 */
export function dormerShape(face: RoofFace, dormer: Dormer): DormerShape | null {
  const tan = Math.hypot(face.g.x, face.g.z)
  if (tan < 1e-6) return null
  const back = { x: -face.downslope.x, z: -face.downslope.z }
  const side = { x: -back.z, z: back.x }
  const foot = topOf(face, dormer.at)
  const height = dormer.frontHeight
  const eave = foot + height
  const own = Math.tan(rad(dormer.pitchDeg))
  const half = dormer.width / 2
  const at = (k: number, s: number) => dormerPoint(dormer, { back, side }, k, s)
  // The main roof rises `tan` a metre back from the front's foot: it meets a line at the eave's height this far back.
  const cheekBack = height / tan
  if (dormer.style === 'shed') {
    if (tan - own < 1e-3) return null
    const shedBack = height / (tan - own)
    const footprint = [at(0, -half), at(0, half), at(shedBack, half), at(shedBack, -half)]
    return { face, back, side, foot, eave, cheekBack: shedBack, ridge: null, shedBack, footprint }
  }
  const ridgeHeight = eave + half * own
  const ridgeBack = (ridgeHeight - foot) / tan
  const footprint = [at(0, -half), at(0, half), at(cheekBack, half), at(ridgeBack, 0), at(cheekBack, -half)]
  return { face, back, side, foot, eave, cheekBack, ridge: { height: ridgeHeight, back: ridgeBack }, shedBack: null, footprint }
}

const cross = (a: Vec2, b: Vec2): number => a.x * b.z - a.z * b.x

/** Twice a ring's signed area, by its corners' cross products. */
function twiceArea(ring: readonly Vec2[]): number {
  let twice = 0
  ring.forEach((a, i) => (twice += cross(a, ring[(i + 1) % ring.length])))
  return twice
}

/**
 * The part of a ring inside a convex window, clipped edge by edge (Sutherland–Hodgman). A ring that is not convex may
 * come back with edges of no width joining its parts, but its area is right, and the area is all that is read. Plain
 * arithmetic: it cannot give up, as a boolean clipper can.
 */
function clipToConvex(subject: readonly Vec2[], window: readonly Vec2[]): Vec2[] {
  const way = twiceArea(window) >= 0 ? 1 : -1
  let out = [...subject]
  window.forEach((a, i) => {
    const b = window[(i + 1) % window.length]
    const edge = sub(b, a)
    const level = (p: Vec2) => way * cross(edge, sub(p, a))
    const input = out
    out = []
    input.forEach((p, k) => {
      const q = input[(k + 1) % input.length]
      const [lp, lq] = [level(p), level(q)]
      if (lp >= 0) out.push(p)
      if ((lp >= 0) !== (lq >= 0)) {
        const t = lp / (lp - lq)
        out.push({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t })
      }
    })
  })
  return out
}

/** How much of a ring's area lies inside a convex window. */
const areaInside = (ring: readonly Vec2[], window: readonly Vec2[]): number => {
  const part = clipToConvex(ring, window)
  return part.length >= 3 ? Math.abs(twiceArea(part)) / 2 : 0
}

/** The plane face a dormer's front stands on: the one just upslope of its middle. */
export function faceOfDormer(faces: readonly RoofFace[], dormer: Pick<Dormer, 'at'>): RoofFace | null {
  for (const face of faces) {
    const up = { x: dormer.at.x - face.downslope.x * NUDGE, z: dormer.at.z - face.downslope.z * NUDGE }
    if (face.polygons.some((polygon) => pointInPolygon(up, polygon)) && faceUnder(faces, up) === face) return face
  }
  return null
}

/**
 * The dormer's shape when it fits (SPEC v17 rule 12): its whole footprint on the one plane face its front stands on,
 * and clear of every footprint in `others`; else null.
 */
export function fittedDormer(faces: readonly RoofFace[], dormer: Dormer, others: readonly (readonly Vec2[])[] = []): DormerShape | null {
  const face = faceOfDormer(faces, dormer)
  const shape = face && dormerShape(face, dormer)
  if (!shape) return null
  // The footprint is convex, and a face's parts never overlap: what of the parts lies in it must be all of it.
  const { footprint } = shape
  const covered = face.polygons.reduce((sum, polygon) => sum + areaInside(polygon, footprint), 0)
  if (!(Math.abs(twiceArea(footprint)) / 2 - covered <= AREA_EPS)) return null
  for (const other of others) if (!(areaInside(other, footprint) <= AREA_EPS)) return null
  return shape
}

/** The roof's dormers that fit, in order, each with its shape; one overlapping a dormer before it does not. */
export function fittedDormers(roof: RoofShape, top = WALL_HEIGHT, walls?: readonly EdgeFace[]): { dormer: Dormer; shape: DormerShape }[] {
  if (!roof.dormers?.length) return []
  const faces = roofFaces(roof, top, walls)
  const kept: { dormer: Dormer; shape: DormerShape }[] = []
  for (const dormer of roof.dormers) {
    const shape = fittedDormer(
      faces,
      dormer,
      kept.map((k) => k.shape.footprint),
    )
    if (shape) kept.push({ dormer, shape })
  }
  return kept
}

/** The footprints of the roof's dormers that fit: what is taken out of its slopes. */
export const dormerFootprints = (roof: RoofShape, faces?: readonly EdgeFace[]): Vec2[][] => fittedDormers(roof, WALL_HEIGHT, faces).map(({ shape }) => shape.footprint)

/** The roof with only the dormers that fit, and how many it lost; the very roof when it lost none. */
export function withFittingDormers(roof: RoofShape, faces?: readonly EdgeFace[]): { roof: RoofShape; removed: number } {
  if (!roof.dormers?.length) return { roof, removed: 0 }
  const kept = fittedDormers(roof, WALL_HEIGHT, faces).map(({ dormer }) => dormer)
  const removed = roof.dormers.length - kept.length
  if (!removed) return { roof, removed: 0 }
  const rest = { ...roof }
  delete rest.dormers
  return { roof: kept.length ? { ...rest, dormers: kept } : rest, removed }
}

/** What a roof edit that loses dormers is told (SPEC v17 rule 12). */
export const removedDormersMessage = (count: number): string =>
  count === 1 ? 'Removed 1 dormer that no longer fits' : `Removed ${count} dormers that no longer fit`

/** A dormer's window: its width between the cheeks and its front's height, metres. */
export const dormerWindowSize = (dormer: Pick<Dormer, 'width' | 'frontHeight'>) => ({ width: dormer.width - 2 * DORMER_WALL, height: dormer.frontHeight })

/** A point of the dormer in the house: `k` back, `s` along the front, `y` metres up. */
export interface DormerCorner {
  x: number
  y: number
  z: number
}

/** One upright piece of a dormer (a cheek, the front's gable): an outline on its own vertical plane, and how thick. */
export interface DormerSlab {
  /** corners of the face on the outside, in order round */
  outline: DormerCorner[]
  /** from the outside face to the inside one */
  through: Vec2
}

/** The dormer's parts in the house: what Dormers draws and the walker meets. */
export interface DormerParts {
  /** the two cheeks and, on a gable, the triangle over the window */
  walls: DormerSlab[]
  /** its roof: one slab per slope, each its top's corners in order round, and its drop straight down */
  roofs: { top: DormerCorner[]; drop: number }[]
  /** the window filling the front between the cheeks: its middle, its size, and the way out of it (down the face) */
  window: { centre: DormerCorner; width: number; height: number; out: Vec2 }
}

/**
 * The dormer's parts. Each cheek stands on the main roof's underside (so it closes the hole the dormer cuts), from
 * the front back to where the main roof meets its top; the gable's triangle and the window stand in the front.
 */
export function dormerParts(dormer: Dormer, shape: DormerShape): DormerParts {
  const half = dormer.width / 2
  const { foot, eave, drop } = { ...shape, drop: shape.face.drop }
  const corner = (k: number, s: number, y: number): DormerCorner => {
    const p = dormerPoint(dormer, shape, k, s)
    return { x: p.x, y, z: p.z }
  }
  const tan = Math.hypot(shape.face.g.x, shape.face.g.z)
  const walls: DormerSlab[] = [-1, 1].map((sign) => {
    const s = sign * half
    // The cheek's top: level back to the main roof on a gable, rising with the shed's slope on a shed.
    const topBack = shape.ridge ? eave : eave + shape.cheekBack * Math.tan(rad(dormer.pitchDeg))
    const outline = [corner(0, s, foot - drop), corner(0, s, eave), corner(shape.cheekBack, s, topBack), corner(shape.cheekBack, s, foot + shape.cheekBack * tan - drop)]
    return { outline, through: { x: -shape.side.x * sign * DORMER_WALL, z: -shape.side.z * sign * DORMER_WALL } }
  })
  if (shape.ridge) {
    walls.push({ outline: [corner(0, -half, eave), corner(0, half, eave), corner(0, 0, shape.ridge.height)], through: { x: shape.back.x * DORMER_WALL, z: shape.back.z * DORMER_WALL } })
  }
  const own = rad(dormer.pitchDeg)
  const roofDrop = DORMER_ROOF_THICKNESS / Math.cos(own)
  const roofs = shape.ridge
    ? [-1, 1].map((sign) => ({
        top: [corner(0, sign * half, eave), corner(0, 0, shape.ridge!.height), corner(shape.ridge!.back, 0, shape.ridge!.height), corner(shape.cheekBack, sign * half, eave)],
        drop: roofDrop,
      }))
    : [
        {
          top: [corner(0, -half, eave), corner(0, half, eave), corner(shape.shedBack!, half, foot + shape.shedBack! * tan), corner(shape.shedBack!, -half, foot + shape.shedBack! * tan)],
          drop: roofDrop,
        },
      ]
  const middle = dormerPoint(dormer, shape, DORMER_WALL / 2, 0)
  return {
    walls,
    roofs,
    window: {
      centre: { x: middle.x, y: foot + dormer.frontHeight / 2, z: middle.z },
      ...dormerWindowSize(dormer),
      out: shape.face.downslope,
    },
  }
}
