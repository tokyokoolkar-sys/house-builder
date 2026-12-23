// v51 (SPEC v51 rule 2): a page where nothing has moved for a while draws about ten pictures a second instead of all the
// screen can show, and goes back to full rate with the first thing that moves. What counts as moving is told by stir():
// every input, every change to the house or the interface, a camera on its way, a changed shadow (PageRest.tsx, shadowKeeper.ts)
// and light still settling (gi/DDGI.tsx).
import { create } from 'zustand'

/** the page rests once nothing has moved for this long */
export const STILL_MS = 2000
/** and then draws this often */
export const RESTING_MS = 100
/** the film grain comes to a stop over this long before the page rests */
const CALMING_MS = 600
/**
 * The grain left while the page rests. A grain that changes with every picture is averaged by the eye, all the more the
 * faster it is drawn; held still at its full strength it would show as a texture, and at ten a second it would crawl.
 */
const RESTING_GRAIN = 0.35

export const useRest = create<{ resting: boolean }>()(() => ({ resting: false }))

let stirredAt = 0

/** Something moved: the page is drawn at full rate, from now for STILL_MS at least. */
export function stir(now: number = performance.now()): void {
  stirredAt = now
  if (useRest.getState().resting) useRest.setState({ resting: false })
}

/** Whether nothing has moved for long enough. */
export const still = (now: number = performance.now()): boolean => now - stirredAt >= STILL_MS

/** What share of its strength the film grain is drawn with now, and how much of `delta` seconds passes for it. */
export function grainNow(delta: number, now: number = performance.now()): { share: number; delta: number } {
  if (useRest.getState().resting) return { share: RESTING_GRAIN, delta: 0 }
  const calm = Math.min(1, Math.max(0, (now - stirredAt - (STILL_MS - CALMING_MS)) / CALMING_MS))
  return { share: 1 - (1 - RESTING_GRAIN) * calm, delta }
}
