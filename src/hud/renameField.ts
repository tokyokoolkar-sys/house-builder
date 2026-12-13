// The Projects menu's inline rename field (SPEC v22 P4), as plain handlers so they can be tested without a DOM.
/**
 * The rename field's handlers: Enter or leaving the field renames, Escape leaves the name as it was (and keeps the menu
 * open). Escape closes the field, and closing it blurs it: `cancelled` makes sure that blur does not rename after all.
 */
export function renameHandlers(cancelled: { current: boolean }, rename: (value: string) => void, onDone: () => void) {
  const settle = (input: { value: string }) => {
    if (cancelled.current) return
    rename(input.value)
    onDone()
  }
  return {
    onBlur: (event: { currentTarget: { value: string } }) => settle(event.currentTarget),
    onKeyDown: (event: { key: string; currentTarget: { value: string }; stopPropagation: () => void }) => {
      if (event.key === 'Enter') settle(event.currentTarget)
      if (event.key === 'Escape') {
        event.stopPropagation()
        cancelled.current = true
        onDone()
      }
    },
  }
}
