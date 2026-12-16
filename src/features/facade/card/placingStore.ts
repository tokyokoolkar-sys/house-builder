// v36 (SPEC v36 rule 11): what the pattern card and the face handles share: which face's card is open, a point or curve
// being placed on it, and a handle drag in progress (shown in place of the stored pattern until it is released).
import { create } from 'zustand'
import type { FacadePattern, Id, Side, Vec2 } from '../../../core/types'
import { useCellEditor } from '../editorStore'

export interface CardFace {
  wallId: Id
  side: Side
}

/** Placing a rule's point, or drawing its curve, by clicking the face. */
export interface Placing {
  ruleIndex: number
  kind: 'point' | 'curve'
}

interface FacePlacingState {
  /** the face whose pattern card is open; null while none is */
  face: CardFace | null
  placing: Placing | null
  /** a curve's points so far, face metres (x along, z up) */
  curve: Vec2[]
  /** a handle being dragged and the pattern as dragged */
  drag: { handle: string; pattern: FacadePattern } | null
}

export const useFacePlacing = create<FacePlacingState>()(() => ({ face: null, placing: null, curve: [], drag: null }))

const sameFace = (a: CardFace | null, b: CardFace | null) => a?.wallId === b?.wallId && a?.side === b?.side

/** The card for a face opened (or closed with null); a face changing drops what was being placed or dragged. */
export function setCardFace(face: CardFace | null): void {
  const state = useFacePlacing.getState()
  if (sameFace(state.face, face)) return
  useFacePlacing.setState({ face, placing: null, curve: [], drag: null })
}

/** Starts placing a rule's point or curve; the same again stops it. */
export function togglePlacing(next: Placing): void {
  const { placing } = useFacePlacing.getState()
  const same = placing?.ruleIndex === next.ruleIndex && placing.kind === next.kind
  useFacePlacing.setState({ placing: same ? null : next, curve: [] })
}

export const stopPlacing = (): void => useFacePlacing.setState({ placing: null, curve: [] })

/** "Edit cell" (SPEC v36 rule 13): opens track D's cell editor on this face through the shared store; placing stops first. */
export function openCellEditor({ wallId, side }: CardFace): void {
  stopPlacing()
  useCellEditor.getState().open({ kind: 'wall', wallId, side })
}
