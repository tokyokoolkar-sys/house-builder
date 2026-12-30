// What the buttons send that stand for keys a finger does not have (SPEC v20 20c rule 3): the strips and the line show them.
import type { ToolKey } from '../core/toolKeys'

export const TURN_BUTTON: { key: ToolKey; label: string; title: string } = { key: 'R', label: 'Turn', title: 'Turn (R)' }

export const DRAFT_BUTTONS: readonly { key: ToolKey; label: string; title: string }[] = [
  { key: 'Enter', label: 'Done', title: 'Done (Enter)' },
  { key: 'Backspace', label: 'Back', title: 'Back: remove the last point (Backspace)' },
  { key: 'Escape', label: 'Cancel', title: 'Cancel (Esc)' },
]
