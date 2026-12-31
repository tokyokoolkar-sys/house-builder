// v57 (SPEC v57 rules 8 to 10): the pictures of every other part of the row: what each stands for, its name, its file in
// public/pictures and the name one jumps to it by. The stair's, the railing's and the drawn opening's are in pictures.ts. No React
// and no three.js, as the script that makes the pictures (scripts/part-pictures.mjs) and the bar both read it.
import {
  FLOOR_FINISH_KINDS,
  GLASS_FLOOR_KINDS,
  GROUND_FINISH_KINDS,
  OPENING_PRESETS,
  ROOF_FINISH_KINDS,
  STAIR_FINISH_KINDS,
  TRIM_FINISH_KINDS,
  WALL_FINISH_KINDS,
} from '../../core/constants'
import type { FinishFamily } from '../../core/finishes'
import type { ColumnSection, Dormer, FloorFinishKind, FurnitureKind, Opening, OpeningSpec, PlantShape, RailingKind, RoofStyle, StreetStyle } from '../../core/types'
import { kindLabel } from '../../hud/finishLabels'
import { FURNITURE_KIND_IDS, FURNITURE_KINDS, FURNITURE_ROOMS, isPlantKind } from '../furniture/furnitureKinds'
import { plantShapes, SHAPE_LABELS } from '../furniture/plantShapes'
import type { ShapeToolKind } from '../shapes/shapeToolStore'
import type { ShapePreset } from '../shapes/wallSnap'
import type { Picture } from './pictures'

export interface PartPicture<Look extends string = string> extends Picture<Look> {
  file: string
  /** the name to jump to it by, where its strip has such names (rule 10) */
  group?: string
}

/** A part's list, each file named by the part and the look: "paint-roof-clayTile". */
const pictures = <Look extends string>(part: string, all: readonly Omit<PartPicture<Look>, 'file'>[]): readonly PartPicture<Look>[] =>
  all.map((one) => ({ ...one, file: `${part}-${one.look.replaceAll(':', '-')}` }))

export type WallLook = 'wall' | 'low' | 'curve'
/** how tall a low wall is over what it stands on, metres */
export const LOW_WALL_HEIGHT = 1

export const WALL_PICTURES = pictures<WallLook>('wall', [
  { look: 'wall', name: 'Wall' },
  { look: 'low', name: 'Low wall' },
  { look: 'curve', name: 'Curve' },
])

export type DoorLook = 'door' | 'double' | 'swing' | 'glass' | 'arch' | 'open'
export type WindowLook = 'small' | 'tall' | 'wide' | 'round' | 'arch' | 'glassWall'

export const DOOR_PICTURES = pictures<DoorLook>('door', [
  { look: 'door', name: 'Door' },
  { look: 'double', name: 'Double' },
  { look: 'swing', name: 'Glass door' },
  { look: 'glass', name: 'Sliding' },
  { look: 'arch', name: 'Arch' },
  { look: 'open', name: 'Open doorway' },
])

export const WINDOW_PICTURES = pictures<WindowLook>('window', [
  { look: 'small', name: 'Small' },
  { look: 'tall', name: 'Tall' },
  { look: 'wide', name: 'Wide' },
  { look: 'round', name: 'Round' },
  { look: 'arch', name: 'Arch' },
  { look: 'glassWall', name: 'Glass wall' },
])

const { door, doubleDoor, windowSmall, windowTall, glassWall } = OPENING_PRESETS

/** What a picture lays, and v57 how its glass opens, where that has to be said (SPEC v57 rule 49). */
export type PictureSpec = OpeningSpec & Pick<Opening, 'glazing'>

/** What each picture lays. Sliding slides because glass that says nothing else does (glassFixed). */
export const DOOR_SPECS: Record<DoorLook, PictureSpec> = {
  door,
  double: doubleDoor,
  swing: { ...glassWall, width: 0.9, height: 2.1, style: 'classic', panes: { across: 1, down: 1 }, glazing: 'hinged' },
  glass: { ...glassWall, width: 1.8, height: 2.1, panes: { across: 2, down: 1 } },
  arch: { ...door, width: 1, height: 2.3, shape: 'arch' },
  open: { ...door, width: 1, fill: 'none' },
}

/** What each picture lays; the glass wall goes up to the top of the wall it is placed in (fitToWall). */
export const WINDOW_SPECS: Record<WindowLook, OpeningSpec> = {
  small: windowSmall,
  tall: windowTall,
  wide: { ...windowSmall, width: 1.8, height: 1.3, sill: 0.9, panes: { across: 3, down: 2 } },
  round: { ...windowSmall, shape: 'round' },
  arch: { ...windowSmall, width: 1, height: 1.5, sill: 0.7, shape: 'arch' },
  glassWall,
}

export type FloorLook = FloorFinishKind | 'opening:round' | 'opening:corners'

export const FLOOR_PICTURES = pictures<FloorLook>('floor', [
  ...[...FLOOR_FINISH_KINDS, ...GLASS_FLOOR_KINDS].map((kind) => ({ look: kind, name: kindLabel(kind) })),
  { look: 'opening:round', name: 'Opening, round' },
  { look: 'opening:corners', name: 'Opening, by corners' },
])

/** Under "Change this floor": all it can wear, the grounds too, whose pictures are Garden's (SPEC v57 rule 9). */
export const FLOOR_FINISH_PICTURES: readonly PartPicture<FloorFinishKind>[] = [
  ...pictures<FloorFinishKind>('floor', [...FLOOR_FINISH_KINDS, ...GLASS_FLOOR_KINDS].map((kind) => ({ look: kind, name: kindLabel(kind) }))),
  ...pictures<FloorFinishKind>('garden-ground', GROUND_FINISH_KINDS.map((kind) => ({ look: kind, name: kindLabel(kind) }))),
]

const ROOFS: readonly RoofStyle[] = ['gable', 'hip', 'flat', 'shed', 'mansard', 'butterfly', 'cone']
export const ROOF_PICTURES = pictures<RoofStyle>('roof', ROOFS.map((style) => ({ look: style, name: kindLabel(style) })))

export const DORMER_PICTURES = pictures<Dormer['style']>('dormer', [
  { look: 'gable', name: 'Gable' },
  { look: 'shed', name: 'Shed' },
])

export const COLUMN_PICTURES = pictures<ColumnSection>('column', [
  { look: 'square', name: 'Square' },
  { look: 'round', name: 'Round' },
])

/** every piece but the plants, which are the garden's */
export const FURNITURE_PICTURES = pictures<FurnitureKind>(
  'furniture',
  FURNITURE_ROOMS.flatMap((room) =>
    FURNITURE_KIND_IDS.filter((kind) => FURNITURE_KINDS[kind].room === room && !isPlantKind(kind)).map((kind) => ({ look: kind, name: FURNITURE_KINDS[kind].label, group: room })),
  ),
)

export type PaintLook = `${FinishFamily}:${string}`

/** In the order of the brush's card; `on`: what is added to a name two of them share, so that no two pictures are called alike. */
const FINISHES: readonly { family: FinishFamily; group: string; on: string; kinds: readonly string[] }[] = [
  { family: 'wall', group: 'Walls', on: 'wall', kinds: WALL_FINISH_KINDS },
  { family: 'floor', group: 'Floors', on: 'floor', kinds: FLOOR_FINISH_KINDS },
  { family: 'roof', group: 'Roofs', on: 'roof', kinds: ROOF_FINISH_KINDS },
  { family: 'trim', group: 'Trim', on: 'trim', kinds: TRIM_FINISH_KINDS },
  { family: 'stair', group: 'Stairs', on: 'stairs', kinds: STAIR_FINISH_KINDS },
]
const shared = (kind: string) => FINISHES.filter(({ kinds }) => kinds.includes(kind)).length > 1

export const PAINT_PICTURES = pictures<PaintLook>(
  'paint',
  FINISHES.flatMap(({ family, group, on, kinds }) =>
    kinds.map((kind) => ({ look: `${family}:${kind}` as const, name: shared(kind) ? `${kindLabel(kind)} ${on}` : kindLabel(kind), group })),
  ),
)

type Fence = Extract<RailingKind, 'picket' | 'slatted' | 'panel' | 'wire'>
const FENCES: readonly Fence[] = ['picket', 'slatted', 'panel', 'wire']
const STREETS: readonly { style: StreetStyle; name: string }[] = [
  { style: 'suburb', name: 'Suburb' },
  { style: 'dutch', name: 'Dutch row' },
  { style: 'japanese', name: 'Japanese street' },
  { style: 'village', name: 'Village lane' },
]

/** A hedge has no shapes to choose from, so its look names none. */
export type PlantLook = `plant:${FurnitureKind}:${PlantShape}` | 'plant:hedge'
export type GardenLook = `ground:${FloorFinishKind}` | `fence:${Fence}` | PlantLook | `street:${StreetStyle}`

export const GARDEN_PICTURES = pictures<GardenLook>('garden', [
  ...GROUND_FINISH_KINDS.map((kind) => ({ look: `ground:${kind}` as const, name: kindLabel(kind), group: 'Ground' })),
  ...FENCES.map((kind) => ({ look: `fence:${kind}` as const, name: kindLabel(kind), group: 'Fences' })),
  ...(['tree', 'small-tree', 'shrub', 'planter'] as const).flatMap((kind) =>
    plantShapes(kind).map((shape) => ({ look: `plant:${kind}:${shape}` as const, name: `${FURNITURE_KINDS[kind].label}, ${SHAPE_LABELS[shape].toLowerCase()}`, group: 'Plants' })),
  ),
  { look: 'plant:hedge', name: FURNITURE_KINDS.hedge.label, group: 'Plants' },
  ...STREETS.map(({ style, name }) => ({ look: `street:${style}` as const, name, group: 'Street' })),
])

/** The knife's three are how it draws: `corners` is its drawing mode `points`. */
export type ShapeLook = Exclude<ShapeToolKind, 'knife'> | ShapePreset | 'knife:rectangle' | 'knife:circle' | 'knife:corners'

export const SHAPE_PICTURES = pictures<ShapeLook>('shape', [
  { look: 'box', name: 'Box' },
  { look: 'cylinder', name: 'Cylinder' },
  { look: 'wedge', name: 'Wedge' },
  { look: 'cone', name: 'Cone' },
  { look: 'sphere', name: 'Sphere' },
  { look: 'niche', name: 'Niche' },
  { look: 'shelf', name: 'Shelf' },
  { look: 'knife:rectangle', name: 'Knife, rectangle' },
  { look: 'knife:circle', name: 'Knife, circle' },
  { look: 'knife:corners', name: 'Knife, by corners' },
])

/** The parts of the row that have pictures here, in its order. */
export const PART_PICTURES = {
  wall: WALL_PICTURES,
  door: DOOR_PICTURES,
  window: WINDOW_PICTURES,
  floor: FLOOR_PICTURES,
  roof: ROOF_PICTURES,
  dormer: DORMER_PICTURES,
  column: COLUMN_PICTURES,
  furniture: FURNITURE_PICTURES,
  paint: PAINT_PICTURES,
  garden: GARDEN_PICTURES,
  shape: SHAPE_PICTURES,
}
