// What the roof tool and the select tool are doing right now. Not saved, not in history.
import { create } from 'zustand'
import type { Id, Vec2 } from '../../core/types'

export interface RoofDrag {
  id: Id
  index: number
  /** the roof's nodes as they are dragged so far */
  nodes: Vec2[]
}

interface RoofDraftState {
  /** the outline the roof tool is placing */
  nodes: Vec2[]
  /** where the roof tool's pointer would place the next node, snapped; null off the lot */
  cursor: Vec2 | null
  /** a node being dragged on the selected roof */
  drag: RoofDrag | null
  setNodes: (nodes: Vec2[]) => void
  setCursor: (cursor: Vec2 | null) => void
  setDrag: (drag: RoofDrag | null) => void
}

export const useRoofDraft = create<RoofDraftState>()((set) => ({
  nodes: [],
  cursor: null,
  drag: null,
  setNodes: (nodes) => set({ nodes }),
  setCursor: (cursor) => set({ cursor }),
  setDrag: (drag) => set({ drag }),
}))
