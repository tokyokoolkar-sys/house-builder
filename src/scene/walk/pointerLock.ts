// Esc in Walk (SPEC v14 rule 9): the browser frees a locked pointer on Esc by itself, and the page may see that same
// Esc as a key. So the first Esc only frees the pointer, and a second one leaves. The rig reports the lock here, and
// the keyboard asks.

/** an Esc this soon after the lock was lost is the one that lost it */
export const UNLOCK_GRACE_MS = 300

let locked = false
let lostAt = -Infinity

/** The rig: the pointer is locked to the view now, or no longer (at this time, performance.now()'s clock). */
export function notePointerLock(on: boolean, at: number = performance.now()): void {
  if (locked && !on) lostAt = at
  locked = on
}

/** Whether an Esc now is the one freeing the pointer: while it is locked, or just after it was freed. */
export function escapeFreesPointer(now: number = performance.now()): boolean {
  return locked || now - lostAt <= UNLOCK_GRACE_MS
}

/** Forgets the lock (tests, and the rig going away). */
export function resetPointerLock(): void {
  locked = false
  lostAt = -Infinity
}
