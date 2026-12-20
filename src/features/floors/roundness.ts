// v46 (SPEC v46 rules 17-20): Smooth blend and Roundness on one floor or flat roof. Its outline as drawn (a floor's
// after the flush, the walls below and the floors beside it; a flat roof's slab after its overhangs) with its corners
// rounded (roundCorners), and the house's walls deciding which corners may round and how far (rule 19).
import { ON_WALL, ROUNDNESS_DEFAULT } from '../../core/constants'
import { wallsOnLevel } from '../../core/levels'
import type { Column, FloorShape, HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { joinedFootprints } from '../roofs/edgeSupports'
import { roundCorners } from './roundCorners'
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
  const radius = roundnessOf(floor)
  if (!(radius > 0) || outline.length < 3) return outline
  const own = near([...joinedFootprints(wallsOnLevel(doc, floor.levelId)), ...besides], outline, ON_WALL)
  const below = (floor.height ?? 0) > 0 ? [] : near(joinedFootprints(restingWalls(doc, floor.levelId)), outline, 0)
  return roundCorners(outline, radius, { square: own.length ? (p) => own.some((ring) => offRing(p, ring) <= ON_WALL) : undefined, inside: below })
}

/** A flat roof that rounds its corners: stored flat (rule 7), Smooth blend on and Roundness above 0. */
export const roundsSlab = (roof: { style?: RoofShape['style'] } & Blend): boolean => roof.style === 'flat' && roundnessOf(roof) > 0

/**
 * What a flat roof's rounded corners must keep covered (rule 19): the walls of its level, as built, and its columns
 * (SPEC v46, built: what holds the roof up, as edgeSupports reads it). None for a roof that rounds nothing.
 */
export function roofCover(doc: HouseDoc, roof: Pick<RoofShape, 'levelId' | 'style'> & Blend): Vec2[][] {
  if (!roundsSlab(roof)) return []
  let levels = covers.get(doc)
  if (!levels) covers.set(doc, (levels = new Map()))
  let cover = levels.get(roof.levelId)
  if (!cover) {
    const columns = Object.values(doc.columns).filter((column) => column.levelId === roof.levelId).map(columnRing)
    levels.set(roof.levelId, (cover = [...joinedFootprints(wallsOnLevel(doc, roof.levelId)), ...columns]))
  }
  return cover
}
/** per house, each level's cover (roofCover): every rounding flat roof asks on every change (a house is never changed in place once asked) */
const covers = new WeakMap<HouseDoc, Map<string, Vec2[][]>>()

/**
 * A flat roof's slab outline with its corners rounded (SPEC v46 rules 18, 19): each corner only as far as everything
 * under it stays covered (`cover`, roofCover). Not flat (rule 7), Smooth blend off or Roundness 0: the very outline.
 */
export function roundSlab<R extends readonly Vec2[]>(roof: { style?: RoofShape['style'] } & Blend, slab: R, cover: readonly (readonly Vec2[])[]): R | Vec2[] {
  if (!roundsSlab(roof) || slab.length < 3) return slab
  return roundCorners(slab, roundnessOf(roof), { inside: near(cover, slab, 0) })
}
