// v18: the kind the furniture tool places next, picked in its catalogue; null = none picked. Kept after a place, so
// several pieces of one kind go down in a row (SPEC v18 rule 4). v52: and the shape each kind of plant is placed in next.
import { create } from 'zustand'
import type { FurnitureKind, PlantShape } from '../../core/types'

export const useFurnitureTool = create<{ picked: FurnitureKind | null; shapes: Partial<Record<FurnitureKind, PlantShape>> }>()(() => ({ picked: null, shapes: {} }))

export const pickFurniture = (picked: FurnitureKind | null): void => useFurnitureTool.setState({ picked })

/** v52: the plants of this kind placed from now on have this shape (SPEC v52 rule 9). */
export const pickPlantShape = (kind: FurnitureKind, shape: PlantShape): void => useFurnitureTool.setState((s) => ({ shapes: { ...s.shapes, [kind]: shape } }))
