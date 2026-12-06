// A wall as upright prisms, for walls a box cannot draw: curved ones and mitred ends.
import { WALL_THICKNESS } from '../../core/constants'
import { signedArea } from '../../core/geometry'
import type { Opening, Vec2, Wall, WallFinish } from '../../core/types'
import { DEFAULT_FINISH } from '../../core/finishes'
import { arcLength, arcOf, leftNormalAt, pointAt, sampleCount } from './arc'
import type { HalfPlane, Join, Region, WallEnd } from './joins'
import { TOLERANCE } from './planar'
import { bandSplits, finishesAt, wallBoxes, type WallBox } from './wallShape'

/** which paint an upright face takes; null for a seam inside the wall, which is not drawn */
export type FaceKind = 'chalk' | 'left' | 'right' | null

export interface Corner extends Vec2 {
  /** the face from this corner to the next */
  face: FaceKind
  /** metres along the wall's arc where this corner stands, for the face's texture; missing counts as 0 */
  s?: number
}

/** A convex outline (positive signedArea) held between two heights. */
export interface Prism {
  corners: Corner[]
  bottom: number
  top: number
}

const HALF = WALL_THICKNESS / 2
const SLIVER = 1e-8

/** The two face points `along` the wall; past an end it carries straight on. */
function section(wall: Wall, length: number, along: number): [left: Vec2, right: Vec2] {
  const held = Math.min(length, Math.max(0, along))
  const centre = pointAt(wall, held)
  const normal = leftNormalAt(wall, held)
  const over = along - held
  // The tangent is the left normal turned a quarter: (-n.z, n.x).
  const x = centre.x - normal.z * over
  const z = centre.z + normal.x * over
  return [
    { x: x + normal.x * HALF, z: z + normal.z * HALF },
    { x: x - normal.x * HALF, z: z - normal.z * HALF },
  ]
}

/** The part of the outline inside the half plane. */
function clip(corners: Corner[], { nx, nz, min }: HalfPlane, edge: FaceKind = 'chalk'): Corner[] {
  const depth = (p: Vec2) => nx * p.x + nz * p.z - min
  const kept: Corner[] = []
  corners.forEach((from, i) => {
    const to = corners[(i + 1) % corners.length]
    const [d1, d2] = [depth(from), depth(to)]
    const inside = d1 >= -TOLERANCE
    if (inside) kept.push(from)
    if (inside === d2 >= -TOLERANCE) return
    const t = d1 / (d1 - d2)
    const cut = { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t }
    // Leaving, the next edge runs along the cut; entering, along the rest of this one.
    const s = from.s !== undefined && to.s !== undefined ? from.s + (to.s - from.s) * t : undefined
    kept.push({ ...cut, face: inside ? edge : from.face, ...(s === undefined ? {} : { s }) })
  })
  return kept
}

/** The parts of the outline inside any of the regions, none of them overlapping. */
function clipToAny(corners: Corner[], anyOf: Region[]): Corner[][] {
  const kept: Corner[][] = []
  let rest = [corners]
  for (const region of anyOf) {
    rest = rest.flatMap((part) => {
      const outside: Corner[][] = []
      let inside = part
      for (const plane of region) {
        // Cut off along a seam, which is not drawn; a later region may still take it.
        outside.push(clip(inside, { nx: -plane.nx, nz: -plane.nz, min: -plane.min }, null))
        inside = clip(inside, plane)
      }
      kept.push(inside)
      return outside.filter((left) => left.length >= 3 && Math.abs(signedArea(left)) > SLIVER)
    })
  }
  return kept
}

function asJoin(end: WallEnd, wall: Wall, atB: boolean, length: number): Join {
  if (typeof end !== 'number') return end
  const planes: HalfPlane[] = []
  if (end < 0) {
    // v1 only trims straight walls, so one plane square to the chord does it.
    const inwards = atB ? -1 : 1
    const nx = ((wall.b.x - wall.a.x) / length) * inwards
    const nz = ((wall.b.z - wall.a.z) / length) * inwards
    const point = atB ? wall.b : wall.a
    planes.push({ nx, nz, min: nx * point.x + nz * point.z - end })
  }
  return { reach: Math.max(0, end), past: [], planes, unions: [], zone: Math.abs(end) + HALF }
}

/** Where a piece is sampled between its two points along the wall, ends included. */
function stations(wall: Wall, length: number, { from, to, overOpening }: WallBox): number[] {
  // A piece over an opening is one flat chord, so that the frame sits flush in it.
  if (overOpening || !arcOf(wall)) return [from, to]
  const count = sampleCount(wall)
  const inner = Array.from({ length: count - 1 }, (_, i) => (length * (i + 1)) / count)
  return [from, ...inner.filter((s) => s > from + TOLERANCE && s < to - TOLERANCE), to]
}

export function wallPrisms(
  wall: Wall,
  openings: readonly Opening[],
  cutHeight: number,
  ends: readonly [WallEnd, WallEnd],
  floor = 0,
): Prism[] {
  const length = arcLength(wall)
  const atA = asJoin(ends[0], wall, false, length)
  const atB = asJoin(ends[1], wall, true, length)
  const prisms: Prism[] = []

  for (const box of wallBoxes(length, openings, cutHeight, [0, 0], floor, bandSplits(wall))) {
    const along = stations(wall, length, box)
    if (box.from <= TOLERANCE && atA.reach > 0) along.unshift(-atA.reach)
    if (box.to >= length - TOLERANCE && atB.reach > 0) along.push(length + atB.reach)

    for (let i = 0; i + 1 < along.length; i++) {
      const [s0, s1] = [along[i], along[i + 1]]
      const [l0, r0] = section(wall, length, s0)
      const [l1, r1] = section(wall, length, s1)
      let corners: Corner[] = [
        { ...l0, face: 'left', s: s0 },
        { ...l1, face: i + 2 === along.length ? 'chalk' : null, s: s1 },
        { ...r1, face: 'right', s: s1 },
        { ...r0, face: i === 0 ? 'chalk' : null, s: s0 },
      ]
      let planes: HalfPlane[]
      let unions: Region[][] = []
      if (s1 <= TOLERANCE) planes = atA.past
      else if (s0 >= length - TOLERANCE) planes = atB.past
      else {
        const near = [...(s0 < atA.zone ? [atA] : []), ...(s1 > length - atB.zone ? [atB] : [])]
        planes = near.flatMap((end) => end.planes)
        unions = near.flatMap((end) => end.unions)
      }
      for (const plane of planes) corners = clip(corners, plane)
      let parts = [corners]
      for (const anyOf of unions) parts = parts.flatMap((part) => clipToAny(part, anyOf))
      for (const part of parts) {
        if (part.length >= 3 && Math.abs(signedArea(part)) > SLIVER) {
          prisms.push({ corners: part, bottom: box.bottom, top: box.top })
        }
      }
    }
  }
  return prisms
}

/** material order of the mesh built from prisms */
export const PRISM_FACES = ['chalk', 'left', 'right'] as const

type Face = (typeof PRISM_FACES)[number]
/** x, y, z, and metres along the wall */
type Point = [x: number, y: number, z: number, s: number]

/** Every triangle of the prisms, with the face it belongs to and the prism that made it. */
function* prismFaces(prisms: readonly Prism[]): Generator<{ face: Face; prism: Prism; points: [Point, Point, Point] }> {
  for (const prism of prisms) {
    const { corners, bottom, top } = prism
    const point = (i: number, y: number): Point => [corners[i].x, y, corners[i].z, corners[i].s ?? 0]
    // Top and bottom, wound to face up and down.
    for (let i = 1; i + 1 < corners.length; i++) {
      yield { face: 'chalk', prism, points: [point(0, top), point(i + 1, top), point(i, top)] }
      yield { face: 'chalk', prism, points: [point(0, bottom), point(i, bottom), point(i + 1, bottom)] }
    }
    for (let i = 0; i < corners.length; i++) {
      const { face } = corners[i]
      if (face === null) continue
      const next = (i + 1) % corners.length
      yield { face, prism, points: [point(i, bottom), point(next, top), point(next, bottom)] }
      yield { face, prism, points: [point(i, bottom), point(i, top), point(next, top)] }
    }
  }
}

/** Triangle corners (x, y, z, ...) for each of PRISM_FACES in turn. */
export function prismTriangles(prisms: readonly Prism[]): [chalk: number[], left: number[], right: number[]] {
  const groups: [number[], number[], number[]] = [[], [], []]
  for (const { face, points } of prismFaces(prisms)) {
    for (const [x, y, z] of points) groups[PRISM_FACES.indexOf(face)].push(x, y, z)
  }
  return groups
}

/** The triangles that wear one finish: x, y, z per corner, and u, v in metres (along the wall, up it). */
export interface Surface {
  finish: WallFinish
  positions: number[]
  uvs: number[]
}

/**
 * The prisms' triangles grouped by what they wear: the chalk of the ends and top, and each side's finish,
 * or its lower band's where the prism stands wholly within the band. Pieces are cut at the band's top
 * (see bandSplits), so no prism spans two finishes.
 */
export function prismSurfaces(prisms: readonly Prism[], wall: Wall): Surface[] {
  const surfaces = new Map<string, Surface>()
  const end = DEFAULT_FINISH.wall()
  for (const { face, prism, points } of prismFaces(prisms)) {
    const finish = face === 'chalk' ? end : finishesAt(wall, prism.top)[face]
    const key = `${finish.kind}:${finish.color}`
    let surface = surfaces.get(key)
    if (!surface) surfaces.set(key, (surface = { finish, positions: [], uvs: [] }))
    // Only the faces that wear a pattern need coordinates; the chalk's are never read.
    for (const [x, y, z, s] of points) {
      surface.positions.push(x, y, z)
      surface.uvs.push(s, y)
    }
  }
  return [...surfaces.values()]
}
