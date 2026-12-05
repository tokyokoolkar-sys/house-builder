import { create } from 'zustand'
import {
  COLUMN_WIDTH_DEFAULT,
  CUTAWAY_MODES,
  OPENING_PRESETS,
  ROOF_OVERHANG,
  ROOF_PITCH_DEFAULT,
  ROOF_PITCH_MAX,
  ROOF_PITCH_MIN,
  ROOF_SLAB_DEFAULT,
  TOAST_MS,
  WALL_HEIGHT,
} from './constants'
import type {
  CutawayMode,
  FloorMaterial,
  Column,
  HoveredNode,
  OpeningPreset,
  OpeningSpec,
  RoofShape,
  RoofStyle,
  Selection,
  ToolId,
  Vec3,
  WallColor,
} from './types'

export interface Toast {
  id: number
  message: string
}

export type RoofSettings = Pick<RoofShape, 'overhang' | 'baseOffset' | 'slabThickness'>
export type ColumnSettings = Pick<Column, 'section' | 'width' | 'height'>

interface UIState {
  tool: ToolId
  cutaway: CutawayMode
  focusBlur: boolean
  topDown: boolean
  selection: Selection | null
  hoveredNode: HoveredNode | null
  /**
   * World point under the cursor, or null when the cursor is off the canvas.
   * The same Vector3 is mutated in place as the cursor moves, so read it with
   * useUI.getState() inside useFrame; subscribing will not report movement.
   */
  pointerWorld: Vec3 | null

  /** the preset last chosen in the opening tool's card */
  openingPreset: OpeningPreset
  /** what the opening tool places next: the preset's spec, as changed in the card */
  openingSpec: OpeningSpec
  openingFlip: boolean
  floorMaterial: FloorMaterial
  roofStyle: RoofStyle
  roofPitchDeg: number
  roofRidgeAlongFirstEdge: boolean
  /** what the roof tool gives a new roof */
  roofSettings: RoofSettings
  paintColor: WallColor
  /** what the column tool places next */
  columnSettings: ColumnSettings

  toasts: Toast[]

  setTool: (tool: ToolId) => void
  setCutaway: (cutaway: CutawayMode) => void
  cycleCutaway: () => void
  toggleFocusBlur: () => void
  toggleTopDown: () => void
  setSelection: (selection: Selection | null) => void
  setHoveredNode: (hoveredNode: HoveredNode | null) => void
  /** Also resets openingSpec to the preset's. */
  setOpeningPreset: (preset: OpeningPreset) => void
  setOpeningSpec: (patch: Partial<OpeningSpec>) => void
  toggleOpeningFlip: () => void
  setFloorMaterial: (material: FloorMaterial) => void
  setRoofStyle: (style: RoofStyle) => void
  setRoofPitchDeg: (deg: number) => void
  toggleRoofRidge: () => void
  setRoofSettings: (patch: Partial<RoofSettings>) => void
  setPaintColor: (color: WallColor) => void
  setColumnSettings: (patch: Partial<ColumnSettings>) => void
  toast: (message: string) => void
}

let nextToastId = 1

// Always read this store through a selector, e.g. useUI((s) => s.tool): a bare
// useUI() call re-renders on every change.
export const useUI = create<UIState>()((set) => ({
  tool: 'select',
  cutaway: 'up',
  focusBlur: true,
  topDown: false,
  selection: null,
  hoveredNode: null,
  pointerWorld: null,

  openingPreset: 'door',
  openingSpec: structuredClone(OPENING_PRESETS.door),
  openingFlip: false,
  floorMaterial: 'oak',
  roofStyle: 'flat',
  roofPitchDeg: ROOF_PITCH_DEFAULT,
  roofRidgeAlongFirstEdge: true,
  roofSettings: { overhang: ROOF_OVERHANG, baseOffset: 0, slabThickness: ROOF_SLAB_DEFAULT },
  paintColor: 'sage',
  columnSettings: { section: 'square', width: COLUMN_WIDTH_DEFAULT, height: WALL_HEIGHT },

  toasts: [],

  // Selection and hover belong to the tool that made them; carrying them over
  // would let Del remove something the new tool does not highlight.
  setTool: (tool) => set((s) => (s.tool === tool ? s : { tool, selection: null, hoveredNode: null })),
  setCutaway: (cutaway) => set({ cutaway }),
  cycleCutaway: () =>
    set((s) => ({ cutaway: CUTAWAY_MODES[(CUTAWAY_MODES.indexOf(s.cutaway) + 1) % CUTAWAY_MODES.length] })),
  toggleFocusBlur: () => set((s) => ({ focusBlur: !s.focusBlur })),
  toggleTopDown: () => set((s) => ({ topDown: !s.topDown })),
  setSelection: (selection) => set({ selection }),
  setHoveredNode: (hoveredNode) => set({ hoveredNode }),
  setOpeningPreset: (openingPreset) => set({ openingPreset, openingSpec: structuredClone(OPENING_PRESETS[openingPreset]) }),
  setOpeningSpec: (patch) => set((s) => ({ openingSpec: { ...s.openingSpec, ...patch } })),
  toggleOpeningFlip: () => set((s) => ({ openingFlip: !s.openingFlip })),
  setFloorMaterial: (floorMaterial) => set({ floorMaterial }),
  setRoofStyle: (roofStyle) => set({ roofStyle }),
  setRoofPitchDeg: (deg) => set({ roofPitchDeg: Math.min(ROOF_PITCH_MAX, Math.max(ROOF_PITCH_MIN, deg)) }),
  toggleRoofRidge: () => set((s) => ({ roofRidgeAlongFirstEdge: !s.roofRidgeAlongFirstEdge })),
  setRoofSettings: (patch) => set((s) => ({ roofSettings: { ...s.roofSettings, ...patch } })),
  setPaintColor: (paintColor) => set({ paintColor }),
  setColumnSettings: (patch) => set((s) => ({ columnSettings: { ...s.columnSettings, ...patch } })),

  toast: (message) => {
    const id = nextToastId++
    // Repeating a message restarts its timer; at most three are on screen.
    set((s) => ({ toasts: [...s.toasts.filter((t) => t.message !== message), { id, message }].slice(-3) }))
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), TOAST_MS)
  },
}))
