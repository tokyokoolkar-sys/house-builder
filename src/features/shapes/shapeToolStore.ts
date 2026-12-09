// What the shape tool places next (SPEC v10 Q5): a kind from its card, or the knife, and solid or cut.
import { create } from 'zustand'
import type { FreeShapeKind, ShapeMode } from '../../core/types'

/** The card's choices: every kind but the prism, which only the knife makes. */
export type ShapeToolKind = Exclude<FreeShapeKind, 'prism'> | 'knife'

export const SHAPE_TOOL_KINDS: readonly ShapeToolKind[] = ['box', 'cylinder', 'wedge', 'cone', 'sphere', 'knife']

interface ShapeToolState {
  kind: ShapeToolKind
  mode: ShapeMode
  setKind: (kind: ShapeToolKind) => void
  setMode: (mode: ShapeMode) => void
}

export const useShapeTool = create<ShapeToolState>()((set) => ({
  kind: 'box',
  mode: 'solid',
  setKind: (kind) => set({ kind }),
  setMode: (mode) => set({ mode }),
}))
