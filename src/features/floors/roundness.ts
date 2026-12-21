// v46 (SPEC v46 rules 17-20): Smooth blend and Roundness on one floor or flat roof. Its outline as drawn (a floor's
// after the flush, the walls below and the floors beside it; a flat roof's slab after its overhangs) with its corners
// rounded (roundCorners), and the house's walls deciding which corners may round and how far (rule 19).
import { ON_WALL, ROUNDNESS_DEFAULT } from '../../core/constants'
import { wallsOnLevel } from '../../core/levels'
import type { Column, FloorShape, HouseDoc, Id, RoofShape, Vec2 } from '../../core/types'
import { isOwnPost } from '../roofs/ownPosts'
import { joinedFootprints } from '../roofs/edgeSupports'
import { roundCorners, roundCornersDetail, type RoundedArc } from './roundCorners'
import { restingWalls } from './slab'

/** What decides a part's rounding: Smooth blend and Roundness. */
export type Blend = Partial<Pick<FloorShape, 'smoothBlend' | 'roundness'>>

/** The radius its corners round by: its Roundness while Smooth blend is on (absent, ROUNDNESS_DEFAULT), else 0. */
export const roundnessOf = (part: Blend): number => (part.smoothBlend ? (part.roundness ?? ROUNDNESS_DEFAULT) : 0)

/** sides of the polygon a round column's footprint is read as, drawn round it so the column is never larger */
const COLUMN_SIDES = 16

/** A column's footprint on the plan: its square, or a polygon round its circle. */
function columnRing({ at, section, width }: Column): Vec2[] {
  const half = width / 2
  if (section === 'square')
    return [
      { x: at.x - half, z: at.z - half },
      { x: at.x + half, z: at.z - half },
      { x: at.x + half, z: at.z + half },
      { x: at.x - half, z: at.z + half },
    ]
  const r = half / Math.cos(Math.PI / COLUMN_SIDES)
  return Array.from({ length: COLUMN_SIDES }, (_, i) => ({ x: at.x + r * Math.cos((2 * Math.PI * i) / COLUMN_SIDES), z: at.z + r * Math.sin((2 * Math.PI * i) / COLUMN_SIDES) }))
}

/** The rings whose box comes within `margin` of the outline's box: the only ones that can reach a corner's arc. */
function near(rings: readonly (readonly Vec2[])[], outline: readonly Vec2[], margin: number): (readonly Vec2[])[] {
  const [x0, x1, z0, z1] = box(outline)
  return rings.filter((ring) => {
    const [rx0, rx1, rz0, rz1] = box(ring)
    return rx0 <= x1 + margin && rx1 >= x0 - margin && rz0 <= z1 + margin && rz1 >= z0 - margin
  })
}

function box(points: readonly Vec2[]): [number, number, number, number] {
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const { x, z } of points) [x0, x1, z0, z1] = [Math.min(x0, x), Math.max(x1, x), Math.min(z0, z), Math.max(z1, z)]
  return [x0, x1, z0, z1]
}

/** distance from p to the ring: 0 inside it */
function offRing(p: Vec2, ring: readonly Vec2[]): number {
  let inside = false
  let best = Infinity
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    if (a.z > p.z !== b.z > p.z && p.x < a.x + ((p.z - a.z) / (b.z - a.z)) * (b.x - a.x)) inside = !inside
    const [dx, dz] = [b.x - a.x, b.z - a.z]
    const l2 = dx * dx + dz * dz
    const f = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0
    best = Math.min(best, Math.hypot(p.x - a.x - dx * f, p.z - a.z - dz * f))
  })
  return inside ? 0 : best
}

/**
 * A floor's drawn outline with its corners rounded (SPEC v46 rules 18, 19): a corner within ON_WALL of a wall on its
 * level (as built, joins included), or of a floor in `besides` (rule 21: the floors it does not fuse with), stays
 * square; a floor reaching over the walls below (not a platform) rounds each corner only as far as those walls stay
 * covered. Smooth blend off or Roundness 0: the very outline (rule 20).
 */
export function roundFloor<R extends readonly Vec2[]>(
  doc: HouseDoc,
  floor: Pick<FloorShape, 'levelId'> & { height?: number } & Blend,
  outline: R,
  besides: readonly (readonly Vec2[])[] = [],
): R | Vec2[] {
  return roundFloorDetail(doc, floor, outline, besides).ring
}

/** v48 (SPEC v48 rule 12): roundFloor, and each corner it rounded with its arc, for a follower to store as curved edges. */
export function roundFloorDetail<R extends readonly Vec2[]>(
  doc: HouseDoc,
  floor: Pick<FloorShape, 'levelId'> & { height?: number } & Blend,
  outline: R,
  besides: readonly (readonly Vec2[])[] = [],
): { ring: R | Vec2[]; arcs: RoundedArc[] } {
  const radius = roundnessOf(floor)
  if (!(radius > 0) || outline.length < 3) return { ring: outline, arcs: [] }
  const own = near([...joinedFootprints(wallsOnLevel(doc, floor.levelId)), ...besides], outline, ON_WALL)
  const below = (floor.height ?? 0) > 0 ? [] : near(joinedFootprints(restingWalls(doc, floor.levelId)), outline, 0)
  return roundCornersDetail(outline, radius, { square: own.length ? (p) => own.some((ring) => offRing(p, ring) <= ON_WALL) : undefined, inside: below })
}

/** A flat roof that rounds its corners: stored flat (rule 7), Smooth blend on and Roundness above 0. */
export const roundsSlab = (roof: { style?: RoofShape['style'] } & Blend): boolean => roof.style === 'flat' && roundnessOf(roof) > 0

/**
 * What a flat roof's rounded corners must keep covered (rule 19): the walls of its level, as built, and its columns
 * (SPEC v46, built: what holds the roof up, as edgeSupports reads it). None for a roof that rounds nothing. v48: not the
 * roof's own posts (roofs/ownPosts), which stand where its rounded corners put them.
 */
export function roofCover(doc: HouseDoc, roof: Pick<RoofShape, 'levelId' | 'style'> & Blend & { id?: Id }): Vec2[][] {
  if (!roundsSlab(roof)) return []
  let known = covers.get(doc)
  if (!known || known.walls !== doc.walls || known.columns !== doc.columns) covers.set(doc, (known = { walls: doc.walls, columns: doc.columns, levels: new Map() }))
  const { levels } = known
  let cover = levels.get(roof.levelId)
  if (!cover) {
    const columns = Object.values(doc.columns).filter((column) => column.levelId === roof.levelId)
    levels.set(roof.levelId, (cover = { walls: joinedFootprints(wallsOnLevel(doc, roof.levelId)), columns, all: [] }))
    cover.all = [...cover.walls, ...columns.map(columnRing)]
  }
  const { walls, columns, all } = cover
  if (!columns.some((column) => isOwnPost(doc, column, roof.id))) return all
  return [...walls, ...columns.filter((column) => !isOwnPost(doc, column, roof.id)).map(columnRing)]
}
/** per house, each level's cover (roofCover): every rounding flat roof asks on every change. Read again once the walls or columns record is new (a commit's copy, store.ts). */
const covers = new WeakMap<HouseDoc, { walls: HouseDoc['walls']; columns: HouseDoc['columns']; levels: Map<string, { walls: Vec2[][]; columns: Column[]; all: Vec2[][] }> }>()

/**
 * A flat roof's slab outline with its corners rounded (SPEC v46 rules 18, 19): each corner only as far as everything
 * under it stays covered (`cover`, roofCover). Not flat (rule 7), Smooth blend off or Roundness 0: the very outline.
 */
export function roundSlab<R extends readonly Vec2[]>(roof: { style?: RoofShape['style'] } & Blend, slab: R, cover: readonly (readonly Vec2[])[]): R | Vec2[] {
  return roundSlabDetail(roof, slab, cover).ring
}

/** roundSlab, and each corner's arc (roundCornersDetail): what a parapet line rounds alongside (roundAlongside). */
export function roundSlabDetail<R extends readonly Vec2[]>(
  roof: { style?: RoofShape['style'] } & Blend,
  slab: R,
  cover: readonly (readonly Vec2[])[],
): { ring: R | Vec2[]; arcs: RoundedArc[] } {
  if (!roundsSlab(roof) || slab.length < 3) return { ring: slab, arcs: [] }
  return roundCornersDetail(slab, roundnessOf(roof), { inside: near(cover, slab, 0) })
}

/** how far from a rounded corner an outline set in from it may have its own corner and still be rounded alongside it */
const ALONGSIDE = 1

/**
 * v46 (SPEC v46 rule 24): an outline lying a little inside a rounded one (a flat roof's parapet edge inside its slab's
 * rim) with its corners rounded alongside: each corner by the radius of the rim's arc nearest it, less how far in it
 * lies from the rim's two runs there, so the two arcs share a centre. A corner with no arc near it stays square.
 */
export function roundAlongside(edge: readonly Vec2[], arcs: readonly RoundedArc[]): readonly Vec2[] {
  if (!arcs.length || edge.length < 3) return edge
  const unit = (a: Vec2, b: Vec2) => {
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1
    return { x: (b.x - a.x) / l, z: (b.z - a.z) / l }
  }
  const off = (d: Vec2, from: Vec2, p: Vec2) => Math.abs(d.x * (p.z - from.z) - d.z * (p.x - from.x))
  return roundCorners(edge, (i) => {
    const p = edge[i]
    let best: RoundedArc | undefined
    let gap = ALONGSIDE
    for (const arc of arcs) {
      const d = Math.hypot(arc.at.x - p.x, arc.at.z - p.z)
      if (d < gap) [best, gap] = [arc, d]
    }
    if (!best) return 0
    const { path } = best
    const [A, B] = [path[0], path[path.length - 1]]
    // The rim's runs at the arc's ends, along the ring towards the corner and on from it.
    const dA = unit(A, path[1])
    const dB = unit(path[path.length - 2], B)
    const turn = Math.abs(Math.atan2(dA.x * dB.z - dA.z * dB.x, dA.x * dB.x + dA.z * dB.z))
    if (turn < 1e-6) return 0
    const radius = Math.hypot(best.at.x - A.x, best.at.z - A.z) / Math.tan(turn / 2)
    return Math.max(0, radius - (off(dA, A, p) + off(dB, B, p)) / 2)
  })
}
