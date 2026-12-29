// What the roof tool and the select tool are doing right now. Not saved, not in history.
import { create } from 'zustand'
import { useHouse } from '../../core/store'
import type { Id, RoofShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'

/** The roof tool places corners by hand, or takes a room's outline. */
export type RoofMode = 'points' | 'room'

/** A change to a roof being made with a handle or an arrow, shown but not yet committed. */
export interface RoofEdit {
  /** the roof as it was when the change began */
  from: RoofShape
  /** the roof as it would be now */
  roof: RoofShape
  /** which handle or arrow is dragged, e.g. "node:2" or "arrow:wedge:2" */
  handle: string
  /** v57: the others selected with it, which change by as much */
  also?: readonly { from: RoofShape; roof: RoofShape }[]
}

/** This roof as the drag has it; null for one it does not change. */
export const draftOf = (edit: RoofEdit | null, id: Id): RoofShape | null =>
  edit === null ? null : edit.from.id === id ? edit.roof : (edit.also?.find(({ from }) => from.id === id)?.roof ?? null)

export interface RoofDraftState {
  mode: RoofMode
  /** the outline the roof tool is placing */
  nodes: Vec2[]
  /** where the roof tool's pointer would place the next node, snapped; null off the lot */
  cursor: Vec2 | null
  edit: RoofEdit | null
  /**
   * The edge whose side arrow or wedge was used last, and the roof it is on: the card's Overhang is that
   * edge's (edge 0 until one is used). Dropped whenever the selection changes.
   */
  selectedEdge: { roofId: Id; index: number } | null
  /** Drops any half-drawn outline. */
  setMode: (mode: RoofMode) => void
  setNodes: (nodes: Vec2[]) => void
  setCursor: (cursor: Vec2 | null) => void
  setEdit: (edit: RoofEdit | null) => void
  setSelectedEdge: (roofId: Id, index: number) => void
}

export const useRoofDraft = create<RoofDraftState>()((set) => ({
  mode: 'points',
  nodes: [],
  cursor: null,
  edit: null,
  selectedEdge: null,
  setMode: (mode) => set({ mode, nodes: [], cursor: null }),
  setNodes: (nodes) => set({ nodes }),
  setCursor: (cursor) => set({ cursor }),
  setEdit: (edit) => set({ edit }),
  setSelectedEdge: (roofId, index) => set({ selectedEdge: { roofId, index } }),
}))

useUI.subscribe((state, before) => {
  // The same object picked again (a click on the selected roof) keeps its edge.
  if (state.selection?.kind !== before.selection?.kind || state.selection?.id !== before.selection?.id) {
    useRoofDraft.setState({ selectedEdge: null })
  }
})

// A point added or removed (or undone) renumbers the edges: the one remembered may now be another.
useHouse.subscribe((state, before) => {
  const edge = useRoofDraft.getState().selectedEdge
  if (!edge) return
  if (state.doc.roofs[edge.roofId]?.nodes.length !== before.doc.roofs[edge.roofId]?.nodes.length) {
    useRoofDraft.setState({ selectedEdge: null })
  }
})

/** The edge the card's Overhang field is about: the last one used on this roof, kept inside its edges. */
export function selectedEdgeOf(roof: RoofShape, selected: RoofDraftState['selectedEdge']): number {
  return selected?.roofId === roof.id ? Math.min(selected.index, roof.nodes.length - 1) : 0
}
