// v57 (SPEC v55 rule 50): whether the floor tool has a corner down, which the strip's Done, Back and Cancel and Esc go by. The corners are the
// tool's own.
import { create } from 'zustand'

export const useFloorDraft = create<{ drawing: boolean }>()(() => ({ drawing: false }))
