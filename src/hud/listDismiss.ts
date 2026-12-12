// How the Hidden and locked list closes (SPEC v14 rule 15): on a press outside it, and on Escape. Kept apart from the
// component so the component file exports only components.

/** Whether a press closes the list: one outside its anchor. The button that opens it sits in the anchor, so its press toggles as before. */
export function outsidePress(anchor: { contains(node: unknown): boolean } | null, target: unknown): boolean {
  return anchor !== null && !anchor.contains(target)
}

/** Escape closes the list and stops there, so the tool's own Escape does not also run (SPEC v14 rule 15). */
export function escapeCloses(event: { key: string; stopPropagation(): void }, onClose: () => void): boolean {
  if (event.key !== 'Escape') return false
  event.stopPropagation()
  onClose()
  return true
}
