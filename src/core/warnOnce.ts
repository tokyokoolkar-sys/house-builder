/** What the console has been told already, so a redraw does not say it again. */
const warned = new Set<string>()

/** Tells the console once about something drawn other than it should be (never a blank app). */
export function warnOnce(message: string, error?: unknown): void {
  if (warned.has(message)) return
  warned.add(message)
  console.warn(message, error)
}
