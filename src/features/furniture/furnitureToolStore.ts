// v18: the kind the furniture tool places next, picked in its catalogue; null = none picked. Kept after a place, so
// several pieces of one kind go down in a row (SPEC v18 rule 4).
import { create } from 'zustand'
import type { FurnitureKind } from '../../core/types'

export const useFurnitureTool = create<{ picked: FurnitureKind | null }>()(() => ({ picked: null }))

export const pickFurniture = (picked: FurnitureKind | null): void => useFurnitureTool.setState({ picked })
