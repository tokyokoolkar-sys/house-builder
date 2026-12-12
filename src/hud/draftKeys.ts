// Which tools show the draft buttons, and what each button sends (SPEC v20 20c rule 3). Kept apart from the
// component so the component file exports only components.
import type { ToolKey } from '../core/toolKeys'
import type { ToolId } from '../core/types'

/** The tools whose drawing a finger has to finish or undo by button. */
export const DRAFT_TOOLS: readonly ToolId[] = ['wall', 'floor', 'roof', 'shape', 'railing', 'measure']

export const DRAFT_BUTTONS: readonly { key: ToolKey; label: string; title: string }[] = [
  { key: 'Enter', label: 'Done', title: 'Done (Enter)' },
  { key: 'Backspace', label: 'Back', title: 'Back: remove the last point (Backspace)' },
  { key: 'Escape', label: 'Cancel', title: 'Cancel (Esc)' },
]
