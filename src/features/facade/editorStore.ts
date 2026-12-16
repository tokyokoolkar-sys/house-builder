// v36 (SPEC v36 rule 13): which pattern the cell editor is open on. The card (track C) opens it, the editor (track D)
// reads and closes it; nothing else lives here, so the two tracks share only this.
import { create } from 'zustand'
import type { Id, Side } from '../../core/types'

/** The pattern being edited: a wall face's layer, or a screen railing's. */
export type CellEditorTarget = { kind: 'wall'; wallId: Id; side: Side } | { kind: 'railing'; railingId: Id }

interface CellEditorState {
  /** null while the editor is closed */
  target: CellEditorTarget | null
  open: (target: CellEditorTarget) => void
  close: () => void
}

export const useCellEditor = create<CellEditorState>()((set) => ({
  target: null,
  open: (target) => set({ target }),
  close: () => set({ target: null }),
}))
