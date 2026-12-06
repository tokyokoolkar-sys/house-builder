// A wall as upright prisms, for walls a box cannot draw: curved ones and mitred ends.
import { WALL_THICKNESS } from '../../core/constants'
import { signedArea } from '../../core/geometry'
import type { Opening, Vec2, Wall } from '../../core/types'
import { arcLength, arcOf, leftNormalAt, pointAt, sampleCount } from './arc'
import type { HalfPlane, Join, Region, WallEnd } from './joins'
import { TOLERANCE } from './planar'
import { wallBoxes, type WallBox } from './wallShape'

/** which paint an upright face takes; null for a seam inside the wall, which is not drawn */
export type FaceKind = 'chalk' | 'left' | 'right' | null

export interface Corner extends Vec2 {
  /** the face from this corner to the next */
  face: FaceKind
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
    kept.push({ ...cut, face: inside ? edge : from.face })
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

  for (const box of wallBoxes(length, openings, cutHeight, [0, 0], floor)) {
    const along = stations(wall, length, box)
    if (box.from <= TOLERANCE && atA.reach > 0) along.unshift(-atA.reach)
    if (box.to >= length - TOLERANCE && atB.reach > 0) along.push(length + atB.reach)

    for (let i = 0; i + 1 < along.length; i++) {
      const [s0, s1] = [along[i], along[i + 1]]
      const [l0, r0] = section(wall, length, s0)
      const [l1, r1] = section(wall, length, s1)
      let corners: Corner[] = [
        { ...l0, face: 'left' },
        { ...l1, face: i + 2 === along.length ? 'chalk' : null },
        { ...r1, face: 'right' },
        { ...r0, face: i === 0 ? 'chalk' : null },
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

/** Triangle corners (x, y, z, ...) for each of PRISM_FACES in turn. */
export function prismTriangles(prisms: readonly Prism[]): [chalk: number[], left: number[], right: number[]] {
  const groups: [number[], number[], number[]] = [[], [], []]
  for (const { corners, bottom, top } of prisms) {
    const point = (i: number, y: number) => [corners[i].x, y, corners[i].z]
    // Top and bottom, wound to face up and down.
    for (let i = 1; i + 1 < corners.length; i++) {
      groups[0].push(...point(0, top), ...point(i + 1, top), ...point(i, top))
      groups[0].push(...point(0, bottom), ...point(i, bottom), ...point(i + 1, bottom))
    }
    corners.forEach(({ face }, i) => {
      if (face === null) return
      const next = (i + 1) % corners.length
      const group = groups[PRISM_FACES.indexOf(face)]
      group.push(...point(i, bottom), ...point(next, top), ...point(next, bottom))
      group.push(...point(i, bottom), ...point(i, top), ...point(next, top))
    })
  }
  return groups
}
