// What the roof tool and the select tool are doing right now. Not saved, not in history.
import { create } from 'zustand'
import type { RoofShape, Vec2 } from '../../core/types'

/** The roof tool places corners by hand, or takes a room's outline. */
export type RoofMode = 'points' | 'room'

/** A change to a roof being made with a handle or a slider, shown but not yet committed. */
export interface RoofEdit {
  /** the roof as it was when the change began */
  from: RoofShape
  /** the roof as it would be now */
  roof: RoofShape
  /** which handle is dragged, e.g. "node:2"; null for a slider */
  handle: string | null
}

interface RoofDraftState {
  mode: RoofMode
  /** the outline the roof tool is placing */
  nodes: Vec2[]
  /** where the roof tool's pointer would place the next node, snapped; null off the lot */
  cursor: Vec2 | null
  edit: RoofEdit | null
  /** Drops any half-drawn outline. */
  setMode: (mode: RoofMode) => void
  setNodes: (nodes: Vec2[]) => void
  setCursor: (cursor: Vec2 | null) => void
  setEdit: (edit: RoofEdit | null) => void
}

export const useRoofDraft = create<RoofDraftState>()((set) => ({
  mode: 'points',
  nodes: [],
  cursor: null,
  edit: null,
  setMode: (mode) => set({ mode, nodes: [], cursor: null }),
  setNodes: (nodes) => set({ nodes }),
  setCursor: (cursor) => set({ cursor }),
  setEdit: (edit) => set({ edit }),
}))
