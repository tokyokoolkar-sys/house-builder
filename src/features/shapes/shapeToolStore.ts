// What the shape tool places next (SPEC v10 Q5): a kind, or the knife, and solid or cut. A preset (SPEC v17
// rule 7: a niche or a shelf) takes over from the kind until another kind is picked.
import { create } from 'zustand'
import type { FreeShape, FreeShapeKind, ShapeMode, WallFinish } from '../../core/types'
import type { DrawMode } from './knife/outline'
import type { ShapePreset } from './wallSnap'

/** Every kind but the prism, which only the knife makes. */
export type ShapeToolKind = Exclude<FreeShapeKind, 'prism'> | 'knife'

export const SHAPE_TOOL_KINDS: readonly ShapeToolKind[] = ['box', 'cylinder', 'wedge', 'cone', 'sphere', 'knife']

/** v57 (SPEC v57 rule 9): what the next one takes after the last that was changed by hand; what it does not say is as at the very first. */
export interface UsedShape {
  size?: Partial<FreeShape['size']>
  finish?: WallFinish
}
/** What has sizes of its own to keep: what the knife makes is as it was drawn, in the finish of what it was drawn on. */
export type ShapeSort = Exclude<ShapeToolKind, 'knife'> | ShapePreset

interface ShapeToolState {
  kind: ShapeToolKind
  mode: ShapeMode
  /** v17: a niche or a shelf, placed on a wall's face; null = the kind */
  preset: ShapePreset | null
  /** v50: how the knife draws */
  draw: DrawMode
  used: Readonly<Partial<Record<ShapeSort, UsedShape>>>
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
  used: {},
  setKind: (kind) => set({ kind, preset: null }),
  // A preset's mode is its own (PRESET_MODES): choosing Solid or Cut leaves the preset for the kind, which takes it.
  setMode: (mode) => set({ mode, preset: null }),
  setPreset: (preset) => set({ preset }),
  setDraw: (draw) => set({ draw }),
}))
