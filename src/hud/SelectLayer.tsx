import { useToolKey } from '../core/toolKeys'
import { useUI } from '../core/ui'
import { useGroundPointer } from '../scene/groundPointer'

/** A left press that travelled further than this was a drag, not a click. */
const CLICK_SLOP_PX = 4

const clearSelection = () => useUI.getState().setSelection(null)

function SelectController() {
  useGroundPointer(0, {
    onClick: (_point, event) => {
      if (event.delta <= CLICK_SLOP_PX) clearSelection()
    },
  })
  useToolKey('Escape', clearSelection)
  return null
}

/**
 * The select tool's only scene behaviour: a click that reaches the ground, or
 * Escape, clears the selection. Selectable objects belong to their features and
 * call stopPropagation() on click so the ground never hears about it.
 */
export function SelectLayer() {
  const active = useUI((s) => s.tool === 'select')
  return active ? <SelectController /> : null
}
