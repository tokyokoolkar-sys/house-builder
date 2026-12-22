// What the shape tool places next (SPEC v10 Q5): a kind from its card, or the knife, and solid or cut. A preset (SPEC v17
// rule 7: a niche or a shelf) takes over from the kind until another kind is picked.
import { create } from 'zustand'
import type { FreeShapeKind, ShapeMode } from '../../core/types'
import type { DrawMode } from './knife/outline'
import type { ShapePreset } from './wallSnap'

/** The card's choices: every kind but the prism, which only the knife makes. */
export type ShapeToolKind = Exclude<FreeShapeKind, 'prism'> | 'knife'

export const SHAPE_TOOL_KINDS: readonly ShapeToolKind[] = ['box', 'cylinder', 'wedge', 'cone', 'sphere', 'knife']

interface ShapeToolState {
  kind: ShapeToolKind
  mode: ShapeMode
  /** v17: a niche or a shelf, placed on a wall's face; null = the kind */
  preset: ShapePreset | null
  /** v50: how the knife draws */
  draw: DrawMode
  setKind: (kind: ShapeToolKind) => void
  setMode: (mode: ShapeMode) => void
  setPreset: (preset: ShapePreset | null) => void
  setDraw: (draw: DrawMode) => void
}

export const useShapeTool = create<ShapeToolState>()((set) => ({
  kind: 'box',
  mode: 'solid',
  preset: null,
  draw: 'points',
  setKind: (kind) => set({ kind, preset: null }),
  // A preset's mode is its own (PRESET_MODES): choosing Solid or Cut leaves the preset for the kind, which takes it.
  setMode: (mode) => set({ mode, preset: null }),
  setPreset: (preset) => set({ preset }),
  setDraw: (draw) => set({ draw }),
}))
