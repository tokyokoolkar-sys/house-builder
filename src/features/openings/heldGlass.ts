// The glass a pasted lone window brings to the opening tool (SPEC v21 rule U2b), with the glazing it had (SPEC v25 V9)
// and its glass unit (SPEC v34 rule 9). The tool's next window takes all three, until the tool is left, a new copy is
// made, or a preset is picked again. Plain state, read by placeOpeningAt.
import { create } from 'zustand'
import type { Glass, GlassUnit, Opening, OpeningSpec } from '../../core/types'
import { useUI } from '../../core/ui'

/** A window's glazing as an opening keeps it: fixed, sliding or v57 hinged. */
export type HeldGlazing = NonNullable<Opening['glazing']>

/**
 * v34: the unit is held for one fill, the fill of the opening it was pasted from (SPEC v34 rule 9): a pasted window's
 * unit goes only to glass, as its glass and glazing do; a pasted door's own unit goes only to that door.
 */
export const useHeldGlass = create<{ glass: Glass | null; glazing: HeldGlazing | null; unit: GlassUnit | null; unitFor: OpeningSpec['fill'] | null }>()(
  () => ({
    glass: null,
    glazing: null,
    unit: null,
    unitFor: null,
  }),
)

// The glass, the glazing and the unit are held and let go together: a call with only a glass clears the other two.
export const holdGlass = (glass: Glass | null, glazing: HeldGlazing | null = null, unit: GlassUnit | null = null, unitFor: OpeningSpec['fill'] = 'glass'): void =>
  useHeldGlass.setState({ glass: glass ? { ...glass } : null, glazing, unit: unit ? { ...unit } : null, unitFor: unit ? unitFor : null })

/** v34: the held unit, if one is held for this fill (SPEC v34 rule 9). */
export function heldUnitFor(fill: OpeningSpec['fill']): GlassUnit | null {
  const { unit, unitFor } = useHeldGlass.getState()
  return unit && unitFor === fill ? unit : null
}

type Finishes = Pick<Opening, 'frame' | 'leaf'>
/** By the very spec the tool holds: with that they go aside for the other name, come back, and are gone. */
const brought = new WeakMap<OpeningSpec, Finishes>()

/** v57: the frame and the leaf of the pasted door or window the tool holds. */
export const holdFinishes = (own: Finishes): void => void brought.set(useUI.getState().openingSpec, structuredClone(own))
export const heldFinishes = (): Finishes | null => brought.get(useUI.getState().openingSpec) ?? null

// Leaving the opening tool (Escape included) lets them go, so a window placed later starts at the default.
useUI.subscribe((state, previous) => {
  if (previous.tool !== 'opening' || state.tool === 'opening') return
  holdGlass(null)
  brought.delete(previous.openingSpec)
})
