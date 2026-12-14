// The glass a pasted lone window brings to the opening tool (SPEC v21 rule U2b), with the glazing it had (SPEC v25 V9)
// and its glass unit (SPEC v34 rule 9). The tool's next window takes all three, until the tool is left, a new copy is
// made, or a preset is picked again. Plain state, read by placeOpeningAt.
import { create } from 'zustand'
import type { Glass, GlassUnit, Opening } from '../../core/types'
import { useUI } from '../../core/ui'

/** A window's glazing as an opening keeps it: fixed or sliding. */
export type HeldGlazing = NonNullable<Opening['glazing']>

export const useHeldGlass = create<{ glass: Glass | null; glazing: HeldGlazing | null; unit: GlassUnit | null }>()(() => ({
  glass: null,
  glazing: null,
  unit: null,
}))

// The glass, the glazing and the unit are held and let go together: a call with only a glass clears the other two.
export const holdGlass = (glass: Glass | null, glazing: HeldGlazing | null = null, unit: GlassUnit | null = null): void =>
  useHeldGlass.setState({ glass: glass ? { ...glass } : null, glazing, unit: unit ? { ...unit } : null })

// Leaving the opening tool (Escape included) lets the glass go, so a window placed later starts at the default.
useUI.subscribe((state, previous) => {
  if (previous.tool === 'opening' && state.tool !== 'opening') holdGlass(null)
})
