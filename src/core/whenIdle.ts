/** A page that always draws, and is late with it, never has nothing to do: what waits is done by then all the same. */
const IDLE_WAIT_MS = 500

/** Runs `work` when the page has nothing else to do, or after `wait` ms; hands back how to call it off. */
export function whenIdle(work: () => void, wait = IDLE_WAIT_MS): () => void {
  if (typeof requestIdleCallback !== 'function') {
    const timer = setTimeout(work, 50)
    return () => clearTimeout(timer)
  }
  const waiting = requestIdleCallback(work, { timeout: wait })
  return () => cancelIdleCallback(waiting)
}
