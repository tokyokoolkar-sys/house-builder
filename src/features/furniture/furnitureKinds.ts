// v18: the catalogue as data (SPEC v18 rules 4 and 5): per kind its label, room, default body and limits. A piece stores
// its own sizes, so changing a row here never redraws an old house; it only changes what the tool places next.
import { FURNITURE_HEIGHT_MAX, FURNITURE_SIZE_MAX, FURNITURE_SIZE_MIN, TREE_HEIGHT_MAX } from '../../core/constants'
import { NATURAL } from '../../core/finishes'
import type { Furniture, FurnitureKind, Id, TrimFinish, Vec2 } from '../../core/types'

export type FurnitureRoom = 'Bedroom' | 'Living' | 'Dining' | 'Kitchen' | 'Bath' | 'Outdoor' | 'Lighting'
/** the catalogue's groups, in the order the panel lists them; v19: Outdoor holds the plants (SPEC v19 rule 8); v21: Lighting the fixtures (SPEC v21 L1) */
export const FURNITURE_ROOMS: readonly FurnitureRoom[] = ['Bedroom', 'Living', 'Dining', 'Kitchen', 'Bath', 'Outdoor', 'Lighting']

export type SizeLimits = [min: number, max: number]
export interface KindInfo {
  label: string
  room: FurnitureRoom
  /** the body's defaults, metres: across its front, front to back, and floor (plus base) to top */
  width: number
  depth: number
  height: number
  /** metres above the floor surface; absent = 0 */
  base?: number
  /** the card's range per size; a size without one takes FURNITURE_SIZE_MIN..MAX (height ..FURNITURE_HEIGHT_MAX) */
  limits?: { width?: SizeLimits; depth?: SizeLimits; height?: SizeLimits }
  /** sanitaryware: no size is edited */
  fixed?: true
  /** may stand in other pieces' zones (chairs, bedside tables, coffee tables) */
  tuck?: true
  /** comes in a left and a right hand (mirrored) */
  handed?: true
  /** v19: a plant, for outside (SPEC v19 rule 8): the exceptions to v18's rules are the plants track's */
  outdoor?: true
  /** v19: the tallest it may be, metres; absent = FURNITURE_HEIGHT_MAX (the save and the card both stop here) */
  heightMax?: number
  /**
   * v21: a fixture fixed to the building, not standing on the floor (SPEC v21 L2, L3): 'ceiling' hangs from its level's
   * ceiling (furniturePose furnitureLift), 'wall' is held on a wall at its base. Neither has a zone, clashes or stops the walker.
   */
  mount?: 'ceiling' | 'wall'
}

// Beds are 0.45 m to the mattress top with a 1.0 m headboard: the body is the headboard's height.
const bed = (label: string, width: number): KindInfo => ({ label, room: 'Bedroom', width, depth: 2, height: 1 })

export const FURNITURE_KINDS: Record<FurnitureKind, KindInfo> = {
  'bed-single': bed('Single bed', 0.9),
  'bed-double': bed('Double bed', 1.2),
  'bed-queen': bed('Queen bed', 1.6),
  'bed-king': bed('King bed', 1.8),
  'bed-super-king': bed('Super king bed', 2),
  'bedside-table': { label: 'Bedside table', room: 'Bedroom', width: 0.45, depth: 0.4, height: 0.5, tuck: true },
  wardrobe: { label: 'Wardrobe', room: 'Bedroom', width: 1, depth: 0.6, height: 2.1, limits: { width: [0.5, 3] } },
  desk: { label: 'Desk', room: 'Bedroom', width: 1.2, depth: 0.6, height: 0.75 },
  'desk-chair': { label: 'Desk chair', room: 'Bedroom', width: 0.5, depth: 0.5, height: 0.9, tuck: true },
  'sofa-2': { label: 'Sofa, 2 seats', room: 'Living', width: 1.6, depth: 0.9, height: 0.85 },
  'sofa-3': { label: 'Sofa, 3 seats', room: 'Living', width: 2.1, depth: 0.9, height: 0.85 },
  'sofa-l': { label: 'L-sofa', room: 'Living', width: 2.6, depth: 1.6, height: 0.85, handed: true },
  armchair: { label: 'Armchair', room: 'Living', width: 0.85, depth: 0.85, height: 0.85 },
  'coffee-table': { label: 'Coffee table', room: 'Living', width: 1.1, depth: 0.6, height: 0.4, tuck: true },
  'tv-unit': { label: 'TV unit', room: 'Living', width: 1.8, depth: 0.45, height: 0.5, limits: { width: [1.2, 3] } },
  bookshelf: { label: 'Bookshelf', room: 'Living', width: 0.8, depth: 0.35, height: 2, limits: { width: [0.4, 3] } },
  'dining-table-4': { label: 'Table, 4 seats', room: 'Dining', width: 1.2, depth: 0.8, height: 0.75 },
  'dining-table-6': { label: 'Table, 6 seats', room: 'Dining', width: 1.8, depth: 0.9, height: 0.75 },
  'dining-table-round': { label: 'Round table', room: 'Dining', width: 1, depth: 1, height: 0.75 },
  'dining-chair': { label: 'Dining chair', room: 'Dining', width: 0.45, depth: 0.5, height: 0.9, tuck: true },
  'kitchen-run': { label: 'Kitchen run', room: 'Kitchen', width: 2.4, depth: 0.6, height: 0.9, limits: { width: [0.6, 6] }, handed: true },
  'wall-cabinet': { label: 'Wall cabinet', room: 'Kitchen', width: 1.2, depth: 0.35, height: 0.75, base: 1.45, limits: { width: [0.3, 6] } },
  'tall-unit': { label: 'Tall unit', room: 'Kitchen', width: 0.6, depth: 0.6, height: 2.1 },
  fridge: { label: 'Fridge', room: 'Kitchen', width: 0.7, depth: 0.7, height: 1.9 },
  island: { label: 'Island', room: 'Kitchen', width: 1.8, depth: 0.9, height: 0.9 },
  wc: { label: 'WC', room: 'Bath', width: 0.4, depth: 0.7, height: 0.8, fixed: true },
  // A basin is sanitaryware too, but its width is a vanity's: only the width is edited.
  basin: { label: 'Basin', room: 'Bath', width: 0.6, depth: 0.45, height: 0.85, limits: { width: [0.6, 1.2], depth: [0.45, 0.45], height: [0.85, 0.85] } },
  bath: { label: 'Bath', room: 'Bath', width: 1.7, depth: 0.75, height: 0.55, fixed: true },
  shower: { label: 'Shower', room: 'Bath', width: 0.9, depth: 0.9, height: 2, fixed: true },
  'washing-machine': { label: 'Washing machine', room: 'Bath', width: 0.6, depth: 0.6, height: 0.85 },
  // v19: plants. A tree's body is its canopy's box; trees may grow to TREE_HEIGHT_MAX.
  shrub: { label: 'Shrub', room: 'Outdoor', width: 0.8, depth: 0.8, height: 0.9, outdoor: true },
  'small-tree': { label: 'Small tree', room: 'Outdoor', width: 1.5, depth: 1.5, height: 3, outdoor: true, heightMax: TREE_HEIGHT_MAX },
  tree: { label: 'Tree', room: 'Outdoor', width: 4, depth: 4, height: 6, outdoor: true, heightMax: TREE_HEIGHT_MAX },
  planter: { label: 'Planter', room: 'Outdoor', width: 0.8, depth: 0.4, height: 0.5, outdoor: true },
  hedge: { label: 'Hedge', room: 'Outdoor', width: 2, depth: 0.6, height: 1.2, outdoor: true },
  // v21: light fixtures (SPEC v21 L1). A pendant's height is its drop, the cord included; the wall light sits against a
  // wall at its base as the wall cabinet does; the table lamp stands on a table's top (its base) and may stand in zones.
  'ceiling-light': { label: 'Ceiling light', room: 'Lighting', width: 0.3, depth: 0.3, height: 0.08, mount: 'ceiling' },
  pendant: { label: 'Pendant', room: 'Lighting', width: 0.35, depth: 0.35, height: 0.6, mount: 'ceiling' },
  'wall-light': { label: 'Wall light', room: 'Lighting', width: 0.15, depth: 0.12, height: 0.25, base: 1.8, mount: 'wall' },
  'floor-lamp': { label: 'Floor lamp', room: 'Lighting', width: 0.4, depth: 0.4, height: 1.6 },
  'table-lamp': { label: 'Table lamp', room: 'Lighting', width: 0.3, depth: 0.3, height: 0.5, base: 0.75, tuck: true },
}

/** Every kind of the catalogue, in table order. */
export const FURNITURE_KIND_IDS = Object.keys(FURNITURE_KINDS) as FurnitureKind[]

export const isFurnitureKind = (kind: string): kind is FurnitureKind => Object.hasOwn(FURNITURE_KINDS, kind)

/** v21: hangs from its level's ceiling (SPEC v21 L2): its height above the floor is worked out, never its base. */
export const hangsFromCeiling = (kind: string): boolean => isFurnitureKind(kind) && FURNITURE_KINDS[kind].mount === 'ceiling'

/** v21: fixed to the ceiling or a wall (SPEC v21 L3): no zone, no clash, and the walker passes it. */
export const isMounted = (kind: string): boolean => isFurnitureKind(kind) && FURNITURE_KINDS[kind].mount !== undefined

/** v21: a light fixture, one of the Lighting group (SPEC v21 L1). */
export const isLightKind = (kind: string): boolean => isFurnitureKind(kind) && FURNITURE_KINDS[kind].room === 'Lighting'

/** v19: a plant, for outside (SPEC v19 rule 8). */
export const isPlantKind = (kind: string): boolean => isFurnitureKind(kind) && FURNITURE_KINDS[kind].outdoor === true

/** What a saved kind this build does not know is taken as: a plain box any size. */
const PLAIN_BOX: KindInfo = { label: 'Furniture', room: 'Living', width: 1, depth: 1, height: 1 }

/** The row of a kind; a kind not in the table (a newer save) gets the plain box. */
export function kindInfo(kind: string): KindInfo {
  return isFurnitureKind(kind) ? FURNITURE_KINDS[kind] : PLAIN_BOX
}

export type FurnitureSize = 'width' | 'depth' | 'height'

/** v19: the tallest a piece of this kind may be (SPEC v19 rule 8): trees TREE_HEIGHT_MAX, the rest FURNITURE_HEIGHT_MAX. */
export const furnitureHeightMax = (kind: string): number => kindInfo(kind).heightMax ?? FURNITURE_HEIGHT_MAX

/** The range the card allows for one size of a kind: its own limits, else the save's. */
export function sizeLimits(kind: string, size: FurnitureSize): SizeLimits {
  const own = kindInfo(kind).limits?.[size]
  if (own) return own
  return [FURNITURE_SIZE_MIN, size === 'height' ? furnitureHeightMax(kind) : FURNITURE_SIZE_MAX]
}

/** Whether the card may change this size: never on fixed kinds, nor where the limits leave one value. */
export function sizeEditable(kind: string, size: FurnitureSize): boolean {
  if (kindInfo(kind).fixed) return false
  const [min, max] = sizeLimits(kind, size)
  return max > min
}

/** Degrees in [0, 360), never -0. */
export function normalDeg(degrees: number): number {
  const turned = ((degrees % 360) + 360) % 360
  return turned + 0 === 360 ? 0 : turned + 0
}

/** The finish a piece is drawn with when it has none of its own: wood, and painted white in kitchens and bathrooms. */
// One shared object per default, frozen: a read never makes a new one, and nobody can change it in place.
const PAINTED_WHITE: TrimFinish = Object.freeze({ kind: 'painted', color: 'chalk' })
const NATURAL_WOOD: TrimFinish = Object.freeze({ kind: 'wood', color: NATURAL.trim.wood })

export function defaultFurnitureFinish(kind: string): TrimFinish {
  const room = kindInfo(kind).room
  // v21: light fixtures are painted white too.
  return room === 'Bath' || room === 'Kitchen' || room === 'Lighting' ? PAINTED_WHITE : NATURAL_WOOD
}

/** A new piece of a kind at its catalogue size, its body centred on `at`. */
export function newFurniture(kind: FurnitureKind, at: Vec2, levelId: Id, rotationDeg = 0, id: Id = crypto.randomUUID()): Furniture {
  const info = kindInfo(kind)
  const piece: Furniture = {
    id,
    levelId,
    kind,
    at: { x: at.x, z: at.z },
    rotationDeg: normalDeg(rotationDeg),
    width: info.width,
    depth: info.depth,
    height: info.height,
  }
  if (info.base) piece.base = info.base
  return piece
}
