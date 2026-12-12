// v18: the Clearances switch beside the cutaway buttons (SPEC v18 rule 10): shows every zone on the active level.
import { toggleClearances, useClearances } from './clearancesStore'

export function ClearancesSwitch() {
  const on = useClearances((s) => s.clearances)
  return (
    <button
      type="button"
      className="icon-button cutaway-button"
      aria-label="Clearances"
      aria-pressed={on}
      title="Clearances: show the room each piece needs, red where it does not fit"
      onClick={toggleClearances}
    >
      <span aria-hidden="true">Clearances</span>
    </button>
  )
}
