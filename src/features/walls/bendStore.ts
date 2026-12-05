import { create } from 'zustand'
import type { Id } from '../../core/types'

/** The wall whose bent preview is standing in for it. */
export const useBendStore = create<{ bending: Id | null }>()(() => ({ bending: null }))
