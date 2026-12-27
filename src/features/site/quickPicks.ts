// v19 track S: the Site card's quick picks (SPEC v19 rule 9). Each press arms the tool that draws the thing, with the
// value that tool's own card would hold for it: a ground finish is a drawn floor, a fence kind a railing, a plant a
// furniture piece from the Outdoor group. The card's buttons call these; the tests call these too (no DOM in the tests).
import { GROUND_LEVEL_ID, SUNKEN_DEPTH_MAX } from '../../core/constants'
import type { FloorFinishKind, FurnitureKind, RailingKind } from '../../core/types'
import { useUI } from '../../core/ui'
import { pickFurniture } from '../furniture/furnitureToolStore'
import { clampRailingHeight } from '../railings/railingKinds'
import { useRailingSettings } from '../railings/railingSettings'

/** The ground finishes, in the order the card lists them. */
export const GROUND_PICKS: readonly { kind: FloorFinishKind; label: string }[] = [
  { kind: 'lawn', label: 'Lawn' },
  { kind: 'gravel', label: 'Gravel' },
  { kind: 'paving', label: 'Paving' },
  { kind: 'deck', label: 'Deck' },
  { kind: 'water', label: 'Water' },
]

/** The fence kinds (SPEC v19 rule 7). */
export const FENCE_PICKS: readonly { kind: RailingKind; label: string }[] = [
  { kind: 'picket', label: 'Picket' },
  { kind: 'slatted', label: 'Slatted' },
  { kind: 'panel', label: 'Panel' },
  { kind: 'wire', label: 'Wire' },
]

/** The plants (SPEC v19 rule 8), the Outdoor group's kinds. */
export const PLANT_PICKS: readonly { kind: FurnitureKind; label: string }[] = [
  { kind: 'shrub', label: 'Shrub' },
  { kind: 'small-tree', label: 'Small tree' },
  { kind: 'tree', label: 'Tree' },
  { kind: 'planter', label: 'Planter' },
  { kind: 'hedge', label: 'Hedge' },
]

/**
 * The height a ground finish arms: a water pool sinks to the floor tool's full depth where the tool allows a sunken
 * floor (the ground only); every other finish, and water off the ground, is flat.
 */
export const groundHeight = (kind: FloorFinishKind, onGround: boolean): number =>
  kind === 'water' && onGround ? -SUNKEN_DEPTH_MAX : 0

/** Arms the Floor tool with a ground finish, in floor mode so its finish picker shows it. */
export function armGround(kind: FloorFinishKind): void {
  const ui = useUI.getState()
  ui.setFloorMaterial(kind)
  ui.setFloorSettings({ height: groundHeight(kind, ui.activeLevelId === GROUND_LEVEL_ID) })
  ui.setFloorMode('floor')
  ui.setTool('floor')
}

/** Arms the Railing tool with a fence kind; the height stays, held to what the kind allows (as the card does). */
export function armFence(kind: RailingKind): void {
  useRailingSettings.setState((s) => ({ look: `plain-${kind}`, height: clampRailingHeight(s.height, kind) }))
  useUI.getState().setTool('railing')
}

/** Arms the Furniture tool with a plant, as a press on it in the catalogue does (a press arms it, never unpicks it). */
export function armPlant(kind: FurnitureKind): void {
  pickFurniture(kind)
  useUI.getState().setTool('furniture')
}