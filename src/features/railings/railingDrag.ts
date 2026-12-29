// v15 rule 8: moving a selected railing by its handles. The drag previews through a draft; release writes one commit.
// Plain functions and a store, so the component beside them exports components only.
import { create } from 'zustand'
import { snapsOff, toCentimetre } from '../../core/noSnap'
import { movedBy } from '../../core/snap'
import { useHouse } from '../../core/store'
import type { HouseDoc, Railing, Vec2 } from '../../core/types'
import { hasScreenLength } from './screen/screenFace'

export interface RailingEdit {
  /** the railing as the drag began */
  from: Railing
  /** the railing as the drag has it now */
  railing: Railing
  /** v57 (SPEC v57 rule 26): the others selected with it, as the height's arrow has them */
  also?: readonly Railing[]
  /** which handle is held, so a release only ends its own drag */
  handle: string
}

export const useRailingEditDraft = create<{ edit: RailingEdit | null; setEdit: (edit: RailingEdit | null) => void }>()((set) => ({
  edit: null,
  setEdit: (edit) => set({ edit }),
}))

/** The railing as the drag has it, or as it is. */
export const drawnRailing = (edit: RailingEdit | null, railing: Railing): Railing => (edit?.railing.id === railing.id ? edit.railing : (edit?.also?.find(({ id }) => id === railing.id) ?? railing))

/** The railing with one point moved to `point`; the others stay where they are. */
export function movePoint(railing: Railing, index: number, point: Vec2): Railing {
  const nodes = railing.nodes.map((p, i) => (i === index ? { x: point.x, z: point.z } : { x: p.x, z: p.z }))
  return { ...railing, nodes }
}

/** The whole railing moved by (dx, dz) on the plan; v56 (SPEC v56 rule 11): by whole centimetres with Alt held. */
export function moveWhole(railing: Railing, dx: number, dz: number): Railing {
  if (!snapsOff()) return { ...railing, nodes: railing.nodes.map((p) => ({ x: p.x + dx, z: p.z + dz })) }
  const by = toCentimetre({ x: dx, z: dz })
  return { ...railing, nodes: railing.nodes.map((p) => ({ x: movedBy(p.x, by.x), z: movedBy(p.z, by.z) })) }
}

/**
 * One commit for a finished drag, unless the house changed while it was held (an undo, say): then the release
 * commits nothing, so the redo survives. v36 E2 review: nor does a drag that leaves a screen no length (all its points
 * in one spot); the screen stays as it was. Returns whether it committed.
 */
export function commitRailingEdit(label: string, pressedOn: HouseDoc, next: Railing): boolean {
  const { doc, commit } = useHouse.getState()
  if (doc !== pressedOn || !doc.railings[next.id]) return false
  if (next.kind === 'screen' && !hasScreenLength(next.nodes)) return false
  commit(label, (draft) => void (draft.railings[next.id] = structuredClone(next)))
  return true
}
