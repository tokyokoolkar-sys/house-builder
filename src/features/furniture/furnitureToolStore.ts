// v18: the kind the furniture tool places next, picked in its strip; null = none picked. Kept after a place, so
// several pieces of one kind go down in a row (SPEC v18 rule 4). v52: and the shape each kind of plant is placed in next.
// v57: and what each sort was given by hand last, which the next of it takes (furnitureHand).
import { create } from 'zustand'
import type { Furniture, FurnitureKind, PlantShape } from '../../core/types'
import { FURNITURE_KIND_IDS, isPlantKind } from './furnitureKinds'

/** Its sizes and its finish, those of them that a hand has changed. */
export type UsedOf = Partial<Pick<Furniture, 'width' | 'depth' | 'height' | 'finish'>>

interface FurnitureHand {
  picked: FurnitureKind | null
  /** the last one picked that is no plant: Garden's are not Furniture's to give back */
  piece: FurnitureKind
  shapes: Partial<Record<FurnitureKind, PlantShape>>
  /** by sort: a kind, and of a plant its kind and its shape */
  used: Readonly<Record<string, UsedOf>>
}

export const useFurnitureTool = create<FurnitureHand>()(() => ({ picked: null, piece: FURNITURE_KIND_IDS[0], shapes: {}, used: {} }))

export const pickFurniture = (picked: FurnitureKind | null): void =>
  useFurnitureTool.setState(picked && !isPlantKind(picked) ? { picked, piece: picked } : { picked })

/** v52: the plants of this kind placed from now on have this shape (SPEC v52 rule 9). */
export const pickPlantShape = (kind: FurnitureKind, shape: PlantShape): void => useFurnitureTool.setState((s) => ({ shapes: { ...s.shapes, [kind]: shape } }))
