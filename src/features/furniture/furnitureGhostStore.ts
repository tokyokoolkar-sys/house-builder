// v18: the piece the furniture tool's next click places (SPEC v18 rule 7), as the pointer last had it; null while no
// kind is picked or before the pointer has been on the floor. The tool writes it, FurnitureGhost draws it.
import { create } from 'zustand'
import type { Furniture } from '../../core/types'

export const useFurnitureGhost = create<{ ghost: Furniture | null }>()(() => ({ ghost: null }))
