// v15 rule 8: moving a selected railing by its handles. The drag previews through a draft; release writes one commit.
// Plain functions and a store, so the component beside them exports components only.
import { create } from 'zustand'
import { useHouse } from '../../core/store'
import type { HouseDoc, Railing, Vec2 } from '../../core/types'

export interface RailingEdit {
  /** the railing as the drag began */
  from: Railing
  /** the railing as the drag has it now */
  railing: Railing
  /** which handle is held, so a release only ends its own drag */
  handle: string
}

export const useRailingEditDraft = create<{ edit: RailingEdit | null; setEdit: (edit: RailingEdit | null) => void }>()((set) => ({
  edit: null,
  setEdit: (edit) => set({ edit }),
}))

/** The railing with one point moved to `point`; the others stay where they are. */
export function movePoint(railing: Railing, index: number, point: Vec2): Railing {
  const nodes = railing.nodes.map((p, i) => (i === index ? { x: point.x, z: point.z } : { x: p.x, z: p.z }))
  return { ...railing, nodes }
}

/** The whole railing moved by (dx, dz) on the plan. */
export function moveWhole(railing: Railing, dx: number, dz: number): Railing {
  return { ...railing, nodes: railing.nodes.map((p) => ({ x: p.x + dx, z: p.z + dz })) }
}

/**
 * One commit for a finished drag, unless the house changed while it was held (an undo, say): then the release
 * commits nothing, so the redo survives. Returns whether it committed.
 */
export function commitRailingEdit(label: string, pressedOn: HouseDoc, next: Railing): boolean {
  const { doc, commit } = useHouse.getState()
  if (doc !== pressedOn || !doc.railings[next.id]) return false
  commit(label, (draft) => void (draft.railings[next.id] = structuredClone(next)))
  return true
}
