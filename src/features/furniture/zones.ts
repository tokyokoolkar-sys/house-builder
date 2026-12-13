// v18: the floor areas a piece needs to be used (SPEC v18 rule 9). Each is a rectangle beside one side of the body, in
// the piece's own frame (front = +z, right = +x, as furniturePose has it), turned and mirrored as the piece is drawn.
import type { Furniture, FurnitureKind, Vec2 } from '../../core/types'
import { isMounted, kindInfo } from './furnitureKinds'
import { furniturePoint } from './furniturePose'
import { isPlant } from './plants'

/** Which side of the body a zone lies on, in the piece's frame as drawn (a mirrored piece's +x side is its 'right'). */
export type ZoneSide = 'front' | 'back' | 'left' | 'right'
export const ZONE_SIDES: readonly ZoneSide[] = ['front', 'back', 'left', 'right']

export interface Zone {
  side: ZoneSide
  /** metres out from the body's side */
  depth: number
  /** the zone's outline on the plan, four points in turn round it */
  outline: Vec2[]
}

/** A zone in the piece's own frame: x0..x1 across, z0..z1 front to back. */
export interface LocalZone {
  side: ZoneSide
  depth: number
  x0: number
  x1: number
  z0: number
  z1: number
}

/** Per kind, the depth of each side's zone (absent: none). Sources in SPEC v18. */
type Depths = Partial<Record<ZoneSide, number>>
const BED: Depths = { front: 0.6, left: 0.6, right: 0.6 }
/** a seated diner pushed back (NKBA), on every side chairs can go */
const DINING: Depths = { front: 0.81, back: 0.81, left: 0.81, right: 0.81 }
const ZONES: Partial<Record<FurnitureKind, Depths>> = {
  // A single bed goes against a wall with one long side: only its +x side needs room (mirrored: its -x side).
  'bed-single': { front: 0.6, right: 0.6 },
  'bed-double': BED,
  'bed-queen': BED,
  'bed-king': BED,
  'bed-super-king': BED,
  wardrobe: { front: 0.6 },
  desk: { front: 0.75 },
  'sofa-2': { front: 0.45 },
  'sofa-3': { front: 0.45 },
  'sofa-l': { front: 0.45 },
  armchair: { front: 0.45 },
  'tv-unit': { front: 0.6 },
  bookshelf: { front: 0.6 },
  'dining-table-4': DINING,
  'dining-table-6': DINING,
  'dining-table-round': DINING,
  'kitchen-run': { front: 0.9 },
  island: { front: 0.9 },
  'tall-unit': { front: 0.9 },
  fridge: { front: 0.9 },
  wc: { front: 0.61, left: 0.25, right: 0.25 },
  basin: { front: 0.6 },
  bath: { front: 0.7 },
  shower: { front: 0.7 },
  'washing-machine': { front: 0.6 },
}

/** The zones of a piece in its own frame, mirror applied (x flipped), not yet turned. */
export function localZones(piece: Pick<Furniture, 'kind' | 'width' | 'depth' | 'mirrored'>): LocalZone[] {
  // v19: plants need no room to be used (SPEC v19 rule 8).
  // v21: nor do fixtures on a ceiling or a wall (SPEC v21 L3).
  if (kindInfo(piece.kind).tuck || isPlant(piece.kind) || isMounted(piece.kind)) return []
  const depths = (ZONES as Record<string, Depths | undefined>)[piece.kind]
  if (!depths) return []
  const [w, d] = [piece.width / 2, piece.depth / 2]
  // The round table's ring of chairs is taken as a square band: its front and back zones reach over the corners.
  const reach = piece.kind === 'dining-table-round' ? (depths.left ?? 0) : 0
  const out: LocalZone[] = []
  for (const own of ZONE_SIDES) {
    const depth = depths[own]
    if (!depth) continue
    // Mirroring flips the piece's x, so its own right side lies at -x.
    const side: ZoneSide = piece.mirrored && own === 'right' ? 'left' : piece.mirrored && own === 'left' ? 'right' : own
    if (side === 'front') out.push({ side, depth, x0: -w - reach, x1: w + reach, z0: d, z1: d + depth })
    else if (side === 'back') out.push({ side, depth, x0: -w - reach, x1: w + reach, z0: -d - depth, z1: -d })
    else if (side === 'right') out.push({ side, depth, x0: w, x1: w + depth, z0: -d, z1: d })
    else out.push({ side, depth, x0: -w - depth, x1: -w, z0: -d, z1: d })
  }
  return out
}

/** A rectangle of the piece's frame on the plan, in turn round it. */
export const localRectOnPlan = (piece: Pick<Furniture, 'at' | 'rotationDeg'>, r: { x0: number; x1: number; z0: number; z1: number }): Vec2[] =>
  [
    { x: r.x0, z: r.z0 },
    { x: r.x1, z: r.z0 },
    { x: r.x1, z: r.z1 },
    { x: r.x0, z: r.z1 },
  ].map((p) => furniturePoint(piece, p))

/** The zones a piece needs on the plan (SPEC v18 rule 9); tuck pieces and kinds without a rule have none. */
export function zonesOf(piece: Furniture): Zone[] {
  return localZones(piece).map((zone) => ({ side: zone.side, depth: zone.depth, outline: localRectOnPlan(piece, zone) }))
}
