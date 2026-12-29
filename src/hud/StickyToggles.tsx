// The sticky Add (Shift) button (SPEC v20 20c rule 4); Pick (Alt) stands in Paint's strip. Pressed shows as the other option buttons do.
import { useStickyKeys } from '../core/stickyKeys'

/** Add to the selection: stays on until tapped off. */
export function AddToggle() {
  const on = useStickyKeys((s) => s.add)
  return (
    <div className="option-row card-row-flags">
      <button type="button" className="option-button" aria-pressed={on} title="Add to selection (Shift)" onClick={() => useStickyKeys.getState().setAdd(!on)}>
        Add to selection
      </button>
    </div>
  )
}
