// What the roof tool and the select tool are doing right now. Not saved, not in history.
import { create } from 'zustand'
import type { Id, RoofShape, Vec2 } from '../../core/types'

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
  /** the outline the roof tool is placing */
  nodes: Vec2[]
  /** where the roof tool's pointer would place the next node, snapped; null off the lot */
  cursor: Vec2 | null
  edit: RoofEdit | null
  setNodes: (nodes: Vec2[]) => void
  setCursor: (cursor: Vec2 | null) => void
  setEdit: (edit: RoofEdit | null) => void
}

export const useRoofDraft = create<RoofDraftState>()((set) => ({
  nodes: [],
  cursor: null,
  edit: null,
  setNodes: (nodes) => set({ nodes }),
  setCursor: (cursor) => set({ cursor }),
  setEdit: (edit) => set({ edit }),
}))
