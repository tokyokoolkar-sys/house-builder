// The sticky Add (Shift) and Pick (Alt) buttons (SPEC v20 20c rule 4). Pressed shows as the other option buttons do.
import { useStickyKeys } from '../core/stickyKeys'

/** Add to the selection: stays on until tapped off. */
export function AddToggle() {
  const on = useStickyKeys((s) => s.add)
  return (
    <div className="option-row card-row-flags">
      <button type="button" className="option-button" aria-label="Add" aria-pressed={on} title="Add to selection (Shift)" onClick={() => useStickyKeys.getState().setAdd(!on)}>
        Add
      </button>
    </div>
  )
}

/** Pick a finish from the scene: stays on until tapped off, and the paint tool turns it off after one pick. */
export function PickToggle() {
  const on = useStickyKeys((s) => s.pick)
  return (
    <div className="option-row card-row-flags">
      <button type="button" className="option-button" aria-label="Pick" aria-pressed={on} title="Pick a finish from the scene (Alt)" onClick={() => useStickyKeys.getState().setPick(!on)}>
        Pick
      </button>
    </div>
  )
}
