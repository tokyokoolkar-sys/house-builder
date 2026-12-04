import { create } from 'zustand'
import { CUTAWAY_MODES, ROOF_PITCH_DEFAULT, ROOF_PITCH_MAX, ROOF_PITCH_MIN, TOAST_MS } from './constants'
import type {
  CutawayMode,
  FloorMaterial,
  HoveredNode,
  OpeningKind,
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

  openingKind: OpeningKind
  openingFlip: boolean
  floorMaterial: FloorMaterial
  roofStyle: RoofStyle
  roofPitchDeg: number
  roofRidgeAlongFirstEdge: boolean
  paintColor: WallColor

  toasts: Toast[]

  setTool: (tool: ToolId) => void
  setCutaway: (cutaway: CutawayMode) => void
  cycleCutaway: () => void
  toggleFocusBlur: () => void
  toggleTopDown: () => void
  setSelection: (selection: Selection | null) => void
  setHoveredNode: (hoveredNode: HoveredNode | null) => void
  setOpeningKind: (kind: OpeningKind) => void
  toggleOpeningFlip: () => void
  setFloorMaterial: (material: FloorMaterial) => void
  setRoofStyle: (style: RoofStyle) => void
  setRoofPitchDeg: (deg: number) => void
  toggleRoofRidge: () => void
  setPaintColor: (color: WallColor) => void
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

  openingKind: 'door',
  openingFlip: false,
  floorMaterial: 'oak',
  roofStyle: 'flat',
  roofPitchDeg: ROOF_PITCH_DEFAULT,
  roofRidgeAlongFirstEdge: true,
  paintColor: 'sage',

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
  setOpeningKind: (openingKind) => set({ openingKind }),
  toggleOpeningFlip: () => set((s) => ({ openingFlip: !s.openingFlip })),
  setFloorMaterial: (floorMaterial) => set({ floorMaterial }),
  setRoofStyle: (roofStyle) => set({ roofStyle }),
  setRoofPitchDeg: (deg) => set({ roofPitchDeg: Math.min(ROOF_PITCH_MAX, Math.max(ROOF_PITCH_MIN, deg)) }),
  toggleRoofRidge: () => set((s) => ({ roofRidgeAlongFirstEdge: !s.roofRidgeAlongFirstEdge })),
  setPaintColor: (paintColor) => set({ paintColor }),

  toast: (message) => {
    const id = nextToastId++
    // Repeating a message restarts its timer; at most three are on screen.
    set((s) => ({ toasts: [...s.toasts.filter((t) => t.message !== message), { id, message }].slice(-3) }))
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), TOAST_MS)
  },
}))
