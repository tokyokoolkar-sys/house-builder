// A wall as upright prisms, for walls a box cannot draw: curved ones and mitred ends.
import { signedArea } from '../../core/geometry'
import { openingShape } from '../../core/openingShape'
import type { Opening, Side, Vec2, Wall, WallFinish } from '../../core/types'
import { wallReach, wallSides } from '../../core/wallFaces'
import { DEFAULT_FINISH } from '../../core/finishes'
import { arcLength, arcOf, leftNormalAt, pointAt } from './arc'
import type { HalfPlane, Join, Region, WallEnd } from './joins'
import { TOLERANCE } from './planar'
import { alongStations } from './wallMath'
import { bandSplits, finishesAt, ON_END, wallBoxes, type WallBox, type WallSkin } from './wallShape'
import { topLineAt, type TopPoint } from './toRoof'

/** which paint an upright face takes; null for a seam inside the wall, which is not drawn */
/** v42 (SPEC v42 P2): 'end' is a face at one of the wall's ends (a join's cut included); 'chalk', any other (a jamb). */
export type FaceKind = 'chalk' | 'end' | 'left' | 'right' | null

export interface Corner extends Vec2 {
  /** the face from this corner to the next */
  face: FaceKind
  /** metres along the wall's arc where this corner stands, for the face's texture; missing counts as 0 */
  s?: number
  /** v15: the prism's top over this corner, where an "up to roof" wall's top slopes; missing, the prism's own top */
  top?: number
  /** v16: the prism's bottom under this corner, over a shaped opening's curve; missing, the prism's own bottom */
  bottom?: number
}

/** A convex outline (positive signedArea) held between two heights. */
export interface Prism {
  corners: Corner[]
  /** the lowest of its corners' bottoms */
  bottom: number
  /** the highest of its corners' tops */
  top: number
  /**
   * v16: a recess's sill or head beside a shaped opening wears the finish of the side it opens to; v42: the top of a
   * piece reaching the top drawn is the wall's top ('top'); missing, chalk
   */
  topFace?: Side | 'top'
  bottomFace?: Side
}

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
  const { left, right } = wallSides(wall)
  return [
    { x: x + normal.x * left, z: z + normal.z * left },
    { x: x - normal.x * right, z: z - normal.z * right },
  ]
}

/** The part of the outline inside the half plane. */
export function clip(corners: Corner[], { nx, nz, min }: HalfPlane, edge: FaceKind = 'chalk'): Corner[] {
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

/** The parts of the outline inside any of the regions, none of them overlapping; a region's cut is an `edge` face. */
function clipToAny(corners: Corner[], anyOf: Region[], edge: FaceKind): Corner[][] {
  const kept: Corner[][] = []
  let rest = [corners]
  for (const region of anyOf) {
    rest = rest.flatMap((part) => {
      const outside: Corner[][] = []
      let inside = part
      for (const plane of region) {
        // Cut off along a seam, which is not drawn; a later region may still take it.
        outside.push(clip(inside, { nx: -plane.nx, nz: -plane.nz, min: -plane.min }, null))
        inside = clip(inside, plane, edge)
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
  return { reach: Math.max(0, end), past: [], planes, unions: [], zone: Math.abs(end) + wallReach(wall) }
}

/** Where a piece is sampled between its two points along the wall, ends included. */
function stations(wall: Wall, { from, to, overOpening, bent }: WallBox): number[] {
  // A piece over a flat opening is one flat chord, so that the frame sits flush in it; over glass it follows the arc.
  if (overOpening && !bent) return [from, to]
  return alongStations(wall, from, to)
}

export function wallPrisms(
  wall: Wall,
  openings: readonly Opening[],
  cutHeight: number,
  ends: readonly [WallEnd, WallEnd],
  floor = 0,
  /** v15: an "up to roof" wall's top (raisedTop), which the pieces reaching the top follow; left out, a flat top */
  raised?: readonly TopPoint[] | null,
  /** v16: the heights, from the wall's bottom, over which an end's corner block is left out for a corner window */
  open: readonly OpenEnd[] = [],
  /** v56: the faces round a recess wear the side it opens to, as the boxes' do; left out, only beside a shaped opening */
  recessed = false,
): Prism[] {
  const length = arcLength(wall)
  const atA = asJoin(ends[0], wall, false, length)
  const atB = asJoin(ends[1], wall, true, length)
  const prisms: Prism[] = []
  // A raised wall is built up to its highest top, and each piece that reaches it is cut down to the line over it.
  const height = raised ? Math.max(cutHeight, ...raised.map((p) => p.top)) : cutHeight
  // v16: a wall with a shaped opening is drawn only as prisms, so they wear the reveals the boxes would (SPEC v12 rule 12).
  const reveals = recessed || openings.some((opening) => openingShape(opening) !== 'rect')

  const boxes: Piece[] = wallBoxes(length, openings, height, [0, 0], floor, bandSplits(wall))
  const blocks = cornerBlocks(boxes, length, floor, height, [atA.reach, atB.reach], open, bandSplits(wall))
  for (const box of [...boxes, ...blocks]) {
    // v16: a corner block is only the stretch past the wall's end; every other piece is sampled along the wall.
    const along = box.block === 0 ? [-atA.reach, 0] : box.block === 1 ? [length, length + atB.reach] : stations(wall, box)
    // v16: over or under a curve, each corner's bottom or top on the piece's line at its place along the wall.
    const onLine = (line: [number, number] | undefined, s: number) => {
      if (!line) return undefined
      const t = box.to - box.from > 0 ? (Math.min(box.to, Math.max(box.from, s)) - box.from) / (box.to - box.from) : 0
      return line[0] + (line[1] - line[0]) * t
    }
    const revealed = reveals ? (box.reveal ?? {}) : {}
    const startsAtA = box.block === 0 || (box.block === undefined && box.from <= ON_END)
    const stopsAtB = box.block === 1 || (box.block === undefined && box.to >= length - ON_END)
    const faces: Pick<Prism, 'topFace' | 'bottomFace'> = {}
    // v42 (SPEC v42 P2): a piece reaching the top drawn has the wall's top over it (a raised wall's sloping top too).
    if (revealed.top) faces.topFace = revealed.top
    else if (box.top >= height - TOLERANCE) faces.topFace = 'top'
    if (revealed.bottom) faces.bottomFace = revealed.bottom
    const sloped = raised && box.top >= height - TOLERANCE ? raised : null
    if (sloped) {
      // Every corner of the top inside the piece is a station, so each piece's top is one plane.
      along.push(...sloped.map((p) => p.s).filter((s) => s > box.from + TOLERANCE && s < box.to - TOLERANCE))
      along.sort((p, q) => p - q)
    }
    if (box.block === undefined && box.from <= TOLERANCE && atA.reach > 0) along.unshift(-atA.reach)
    if (box.block === undefined && box.to >= length - TOLERANCE && atB.reach > 0) along.push(length + atB.reach)

    for (let i = 0; i + 1 < along.length; i++) {
      const [s0, s1] = [along[i], along[i + 1]]
      const [l0, r0] = section(wall, length, s0)
      const [l1, r1] = section(wall, length, s1)
      // v42 (SPEC v42 P2): a piece's first or last face is one of the wall's ends where its box starts at a or stops at b,
      // to ON_END (a curved hole touching an end has its stations, and their boxes, stop a hair short of it); elsewhere
      // it is a jamb (a corner block's face towards its corner window's hole is one).
      let corners: Corner[] = [
        { ...l0, face: 'left', s: s0 },
        { ...l1, face: i + 2 === along.length ? (revealed.plus ?? (stopsAtB ? 'end' : 'chalk')) : null, s: s1 },
        { ...r1, face: 'right', s: s1 },
        { ...r0, face: i === 0 ? (revealed.minus ?? (startsAtA ? 'end' : 'chalk')) : null, s: s0 },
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
      // What a join cuts off is at the wall's end: the cut is an end face.
      for (const plane of planes) corners = clip(corners, plane, 'end')
      let parts = [corners]
      for (const anyOf of unions) parts = parts.flatMap((part) => clipToAny(part, anyOf, 'end'))
      for (const part of parts) {
        if (part.length < 3 || Math.abs(signedArea(part)) <= SLIVER) continue
        if (!sloped && !box.bottomAt && !box.topAt) {
          prisms.push({ corners: part, bottom: box.bottom, top: box.top, ...faces })
          continue
        }
        const line = sloped ? topLineAt(sloped, Math.min(length, Math.max(0, (s0 + s1) / 2))) : () => Infinity
        const corners = part.map((corner) => {
          const s = corner.s ?? 0
          const bottom = onLine(box.bottomAt, s) ?? box.bottom
          const top = Math.max(bottom, Math.min(onLine(box.topAt, s) ?? box.top, line(s)))
          return { ...corner, top, ...(box.bottomAt ? { bottom } : {}) }
        })
        const top = Math.max(...corners.map((corner) => corner.top))
        if (top > box.bottom + TOLERANCE) prisms.push({ corners, bottom: box.bottom, top, ...faces })
      }
    }
  }
  return prisms
}

/** v16: an end of the wall whose corner block is left out between two heights, for a corner window (SPEC v16 rule 10) */
export interface OpenEnd {
  /** 0 at a, 1 at b */
  end: 0 | 1
  bottom: number
  top: number
}

/** A piece of the wall; `block` marks the stretch past one end that only fills the corner there. */
type Piece = WallBox & { block?: 0 | 1 }

/**
 * v16: the corner block at each joined end where an opening's hole reaches the very end of the wall (a corner
 * window's, SPEC v16 rules 10, 11): the stretch past the end is filled over the heights no piece reaching that end
 * fills, except where the end is `open`. Cut at the bands' heights, as every piece is. None for a wall whose
 * openings all stop short of its ends, so walls before v16 are drawn as they were.
 */
function cornerBlocks(
  boxes: readonly WallBox[],
  length: number,
  floor: number,
  height: number,
  reach: readonly [number, number],
  open: readonly OpenEnd[],
  splits: readonly number[],
): Piece[] {
  const blocks: Piece[] = []
  for (const end of [0, 1] as const) {
    if (reach[end] <= 0) continue
    const filled = [
      ...boxes.filter((box) => (end === 0 ? box.from <= TOLERANCE : box.to >= length - TOLERANCE)).map((box): [number, number] => [box.bottom, box.top]),
      ...open.filter((o) => o.end === end).map((o): [number, number] => [o.bottom, o.top]),
    ].sort((p, q) => p[0] - q[0])
    let low = floor
    const gaps: [number, number][] = []
    for (const [bottom, top] of filled) {
      if (bottom > low + TOLERANCE) gaps.push([low, Math.min(bottom, height)])
      low = Math.max(low, top)
    }
    if (height > low + TOLERANCE) gaps.push([low, height])
    for (const [bottom, top] of gaps) {
      if (top - bottom <= TOLERANCE) continue
      const at = end === 0 ? 0 : length
      const heights = [bottom, ...splits.filter((h) => h > bottom + TOLERANCE && h < top - TOLERANCE).sort((p, q) => p - q), top]
      for (let i = 0; i + 1 < heights.length; i++) blocks.push({ from: at, to: at, bottom: heights[i], top: heights[i + 1], block: end })
    }
  }
  return blocks
}

/** material order of the mesh built from prisms (prismTriangles): the ends and top go with the chalk */
export const PRISM_FACES = ['chalk', 'left', 'right'] as const

/** v42: what a triangle of the prisms is: the wall's ends, its top, another chalk face (a jamb), or a side */
type Face = 'chalk' | 'end' | 'top' | 'left' | 'right'
/** x, y, z, and metres along the wall */
type Point = [x: number, y: number, z: number, s: number]

/** Every triangle of the prisms, with the face it belongs to and the prism that made it. */
function* prismFaces(prisms: readonly Prism[]): Generator<{ face: Face; prism: Prism; points: [Point, Point, Point] }> {
  for (const prism of prisms) {
    const { corners, bottom, top } = prism
    const point = (i: number, y: number): Point => [corners[i].x, y, corners[i].z, corners[i].s ?? 0]
    // v15: an "up to roof" piece's top slopes, each corner at its own height; v16: so may a piece's bottom over a curve.
    const high = (i: number): Point => point(i, corners[i].top ?? top)
    const low = (i: number): Point => point(i, corners[i].bottom ?? bottom)
    const topFace: Face = prism.topFace ?? 'chalk'
    const bottomFace: Face = prism.bottomFace ?? 'chalk'
    // Top and bottom, wound to face up and down.
    for (let i = 1; i + 1 < corners.length; i++) {
      yield { face: topFace, prism, points: [high(0), high(i + 1), high(i)] }
      yield { face: bottomFace, prism, points: [low(0), low(i), low(i + 1)] }
    }
    for (let i = 0; i < corners.length; i++) {
      const { face } = corners[i]
      if (face === null) continue
      const next = (i + 1) % corners.length
      yield { face, prism, points: [low(i), high(next), low(next)] }
      yield { face, prism, points: [low(i), high(i), high(next)] }
    }
  }
}

/** The level direction of an upright triangle: from its first point to the farthest from it across the ground. */
function acrossFace(points: readonly Point[]): Vec2 {
  let best = { x: 0, z: 0, length: 0 }
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const [x, z] = [points[j][0] - points[i][0], points[j][2] - points[i][2]]
      const length = Math.hypot(x, z)
      if (length > best.length + 1e-12) best = { x, z, length }
    }
  }
  return best.length > 0 ? { x: best.x / best.length, z: best.z / best.length } : { x: 0, z: 0 }
}

/** Triangle corners (x, y, z, ...) for each of PRISM_FACES in turn. */
export function prismTriangles(prisms: readonly Prism[]): [chalk: number[], left: number[], right: number[]] {
  const groups: [number[], number[], number[]] = [[], [], []]
  for (const { face, points } of prismFaces(prisms)) {
    const group = face === 'left' || face === 'right' ? PRISM_FACES.indexOf(face) : 0
    for (const [x, y, z] of points) groups[group].push(x, y, z)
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
 * The prisms' triangles grouped by what they wear: each side's finish, or its lower band's where the prism stands wholly
 * within the band; v42: the ends and top what `skin` gives (SPEC v42 P1), chalk without one, as every other face (a
 * jamb). Pieces are cut at the band's top (see bandSplits), so no prism spans two finishes.
 */
export function prismSurfaces(prisms: readonly Prism[], wall: Wall, skin?: WallSkin, lift = 0): Surface[] {
  const surfaces = new Map<string, Surface>()
  const chalk = DEFAULT_FINISH.wall()
  // v19: on a curved wall `s` is metres along its middle line; a face's own metres are as many radians at its own
  // radius, so each corner's u is scaled by how far it stands from the centre (a pattern stretched by no more than float noise).
  const arc = arcOf(wall)
  const along = (x: number, z: number, s: number) => (arc ? (s * Math.hypot(x - arc.center.x, z - arc.center.z)) / arc.radius : s)
  // v42: across the wall in metres, for its top: from the centre of its circle, or along its left normal.
  const normal = arc ? null : leftNormalAt(wall, 0)
  const across = (x: number, z: number) =>
    arc ? Math.hypot(x - arc.center.x, z - arc.center.z) : (x - wall.a.x) * normal!.x + (z - wall.a.z) * normal!.z
  const finishOf = (face: Face, top: number): WallFinish => {
    if (face === 'left' || face === 'right') return finishesAt(wall, top)[face]
    if (face === 'end' && skin) return skin.ends(top)
    return face === 'top' && skin ? skin.top(top) : chalk
  }
  for (const { face, prism, points } of prismFaces(prisms)) {
    const finish = finishOf(face, prism.top)
    const key = `${finish.kind}:${finish.color}`
    let surface = surfaces.get(key)
    if (!surface) surfaces.set(key, (surface = { finish, positions: [], uvs: [] }))
    // v42: an end's u runs across it, along the face's own line (the same for both triangles of a face).
    const run = face === 'end' ? acrossFace(points) : null
    for (const [x, y, z, s] of points) {
      surface.positions.push(x, y, z)
      // v43 (SPEC v43 J2): v up from the house's ground, the wall standing `lift` up.
      if (run) surface.uvs.push(x * run.x + z * run.z, y + lift)
      else if (face === 'top') surface.uvs.push(along(x, z, s), across(x, z))
      else surface.uvs.push(face === 'chalk' ? s : along(x, z, s), y + lift)
    }
  }
  return [...surfaces.values()]
}
