// Which tools show the draft buttons, and what each button sends (SPEC v20 20c rule 3). Kept apart from the
// component so the component file exports only components.
import type { ToolKey } from '../core/toolKeys'
import type { ToolId } from '../core/types'

/** The tools whose drawing a finger has to finish or undo by a button of their card. v55: a railing's are in the strip; v57: Measure's in its line, a floor's, a roof's and the knife's in their strips. */
export const DRAFT_TOOLS: readonly ToolId[] = ['wall']

/** The tools whose R turns what is being placed or drawn: a finger has no R, so the card shows Turn (v20 20c). v57: Room's is where its line stands. */
export const TURN_TOOLS: readonly ToolId[] = ['opening', 'furniture', 'wall']

export const TURN_BUTTON: { key: ToolKey; label: string; title: string } = { key: 'R', label: 'Turn', title: 'Turn (R)' }

export const DRAFT_BUTTONS: readonly { key: ToolKey; label: string; title: string }[] = [
  { key: 'Enter', label: 'Done', title: 'Done (Enter)' },
  { key: 'Backspace', label: 'Back', title: 'Back: remove the last point (Backspace)' },
  { key: 'Escape', label: 'Cancel', title: 'Cancel (Esc)' },
]
