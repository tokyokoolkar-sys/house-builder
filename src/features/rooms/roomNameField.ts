// v22 (SPEC v22 N1): the room name field's handlers, as plain functions so they can be tested without a DOM.
/**
 * Enter or leaving the field commits; Escape restores the stored name. `pending` holds text typed and not yet
 * committed: when the field goes away first (another room selected, whose key starts a new field), unmount commits it
 * through `commit`, which names the room the field was made for, never the newly selected one.
 */
export function roomNameHandlers(pending: { current: string | null }, commit: (value: string) => void, stored: () => string) {
  const settle = (value: string) => {
    pending.current = null
    commit(value)
  }
  return {
    onChange: (event: { currentTarget: { value: string } }) => {
      pending.current = event.currentTarget.value
    },
    onBlur: (event: { currentTarget: { value: string } }) => settle(event.currentTarget.value),
    onKeyDown: (event: { key: string; currentTarget: { value: string; blur: () => void } }) => {
      if (event.key === 'Enter') {
        settle(event.currentTarget.value)
        event.currentTarget.blur()
      } else if (event.key === 'Escape') {
        // Back to the stored name; leaving the field then changes nothing.
        pending.current = null
        event.currentTarget.value = stored()
        event.currentTarget.blur()
      }
    },
    onUnmount: () => {
      if (pending.current !== null) settle(pending.current)
    },
  }
}
