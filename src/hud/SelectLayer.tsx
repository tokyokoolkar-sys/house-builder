import { useToolKey } from '../core/toolKeys'
import { useUI } from '../core/ui'
import { useGroundPointer } from '../scene/groundPointer'
import { clickSlop, tapAllowed } from '../core/pointer'
import { BarTracker } from '../features/bar/BarTracker'
import { LooksAhead } from '../features/bar/LooksAhead'
import { NumberTracker } from '../scene/NumberTracker'

const clearSelection = () => useUI.getState().setSelection(null)

function SelectController() {
  useGroundPointer(0, {
    onClick: (_point, event) => {
      // v20 rule 2: a touch a second finger joined was the camera's.
      if (event.delta <= clickSlop() && tapAllowed(event)) clearSelection()
    },
  })
  // In edit mode Escape leaves the mode and keeps the selection (SPEC v9 Q2): the key handler does that.
  useToolKey('Escape', () => {
    if (!useUI.getState().editing) clearSelection()
  })
  return null
}

/**
 * The select tool's only scene behaviour: a click that reaches the ground, or
 * Escape out of edit mode, clears the selection. Selectable objects belong to their features and
 * call stopPropagation() on click so the ground never hears about it. v55: with the bar's place, which goes by what is selected, and what the strip's pictures need to be quick.
 */
export function SelectLayer() {
  const active = useUI((s) => s.tool === 'select')
  return active ? (
    <>
      <SelectController />
      <BarTracker />
      <NumberTracker />
      <LooksAhead />
    </>
  ) : (
    // The storey's arrow and the knife's have their number with another tool too.
    <NumberTracker />
  )
}
