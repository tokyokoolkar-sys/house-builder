// v35 traced glass (SPEC v35 rules 2, 4, 6): what a drawn glass pane says about the unit it belongs to. Every glass site
// (openings, railings, voids and stairs, dormers) puts this in its pane meshes' userData under GLASS_UNIT; the traced
// glass reads it to tell traced panes from pass-through ones, to find a unit's outer pane and to shift the view through
// the unit's glass and air. Pure and free of three's node modules, so the sites (in the main chunk, WebGL included)
// can import it without loading anything of the traced glass; contract.ts re-exports it for the DDGI side.
import type { Object3D } from 'three'
import type { GlassUnit } from '../../../core/types'

/** the userData key a pane mesh carries its GlassUnitData under */
export const GLASS_UNIT = 'glassUnit'

/**
 * One drawn pane's unit, in metres. Runtime only: never written to the house file (rule 9).
 * - `key` names the unit: the owner's id and the unit's place in it (an opening's id and the unit's centre across the
 *   wall, so a corner window's two halves are two units; a railing panel's owner and size or place).
 * - `paneKey` names this pane: `key` and the pane's `z`. A pane is found by it, never by mesh identity: an edit
 *   elsewhere in the house may remount the glass meshes (rule 6), and the same pane must keep the same paneKey.
 *   Unrelated edits (another wall moved, a floor changed) keep it; an edit of the opening itself may change it.
 * - `z`: the pane centre's offset from the unit's centre along the pane's local +Z, which for a unit of several panes is
 *   the unit's axis (openingModel makes all of those: rectangles, outlines, corner runs). Relative to the unit's centre
 *   only, never to the mesh's origin: an outline pane's mesh stands at the opening's centre (partPosition), so a pane's
 *   centre is taken from its geometry's bounds (the pane record's centre, layout.ts), and the unit's centre is that
 *   minus z along the axis.
 * - `depth`: the drawn unit's whole depth; `glass`: the sum of its panes' depths. A one-pane unit has z 0 and
 *   depth = glass = its drawn thickness.
 * - `bent`: the pane is bent along a curved wall (world-space geometry, no flat face): never traced (rule 2).
 * An InstancedMesh of railing panels carries one GlassUnitData for all its instances: they are equal one-pane units,
 * and each instance is a pane and a unit of its own in the traced glass (GlassHost.paneIndex).
 */
export interface GlassUnitData {
  key: string
  paneKey: string
  unitKind: GlassUnit['kind']
  z: number
  depth: number
  glass: number
  bent?: true
}

/** A pane's kind for the traced glass: 1 traced (T), 2 drawn as today and crossed with its tint (P). */
export type PaneKind = 1 | 2
export const PANE_TRACED: PaneKind = 1
export const PANE_PASS: PaneKind = 2

/** metres as a key's text, to a tenth of a millimetre, so float noise never changes a key (and -0 reads as 0) */
const keyMetres = (m: number): string => String(Math.round(m * 1e4) / 1e4 + 0)

/** The paneKey of the pane at `z` in the unit `key`. */
export const paneKeyOf = (key: string, z: number): string => `${key}#${keyMetres(z)}`

/** The unit's place in its owner (an opening's unit centre across the wall, `across`), as the start of a key. */
export const unitPlaceKey = (across: number): string => `@${keyMetres(across)}`

/** One pane's unit data; `z`, `depth` and `glass` as GlassUnitData has them. */
export function glassUnitData(key: string, unitKind: GlassUnit['kind'], z: number, depth: number, glass: number, bent = false): GlassUnitData {
  return { key, paneKey: paneKeyOf(key, z), unitKind, z, depth, glass, ...(bent ? { bent: true as const } : {}) }
}

/** A one-pane unit of this thickness (railings, voids and stairs, dormers, bent glass). */
export const onePaneUnit = (key: string, thickness: number, bent = false): GlassUnitData => glassUnitData(key, 'thin', 0, thickness, thickness, bent)

/** The unit data with its owner's id put in front of its key and paneKey (openingModel's keys are the place only). */
export const ownedUnit = (owner: string, unit: GlassUnitData): GlassUnitData => ({ ...unit, key: owner + unit.key, paneKey: owner + unit.paneKey })

/** What a mesh's userData says of its unit, if anything. */
export const unitDataOf = (object: Object3D): GlassUnitData | undefined => object.userData[GLASS_UNIT] as GlassUnitData | undefined

/** userData that carries this unit data (memoise it: a new object every render would be applied again every render). */
export const unitUserData = (unit: GlassUnitData): Record<string, unknown> => ({ [GLASS_UNIT]: unit })
