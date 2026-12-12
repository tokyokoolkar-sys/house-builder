// v19: the plants (SPEC v19 rule 8): the Outdoor kinds and the exceptions v18's rules make for them, in one place.
// A tree's body is its canopy's box; its trunk, a square at the centre, is what the walker meets.
import { MeshStandardMaterial } from 'three'
import { kindInfo } from './furnitureKinds'

/** Whether a kind is a plant: no zones, no wall snap, no clashes, fixed colours, picked by its drawn mesh. */
export const isPlant = (kind: string): boolean => kindInfo(kind).outdoor === true

/** a tree's trunk is this square, metres; a small tree's this */
export const TREE_TRUNK = 0.3
export const SMALL_TREE_TRUNK = 0.15

/** The side of a plant's trunk (square, at its centre), or undefined for a plant without one (a shrub, a planter). */
export function trunkSize(kind: string): number | undefined {
  if (kind === 'tree') return TREE_TRUNK
  if (kind === 'small-tree') return SMALL_TREE_TRUNK
  return undefined
}

/** The plants' fixed colours, drawn as vertex colours (not a trim finish). */
export const PLANT_COLORS = { foliage: '#4f7f3a', trunk: '#6b4a2f', terracotta: '#b8643e', soil: '#3f6b30' } as const

/** The one material every plant is drawn with: its colours are in its vertices. */
export const PLANT_MATERIAL = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })
