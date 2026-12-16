// v36 (SPEC v36 rule 7): a bounded cache of things that hold GPU memory (part geometries, sheet materials, hole
// textures), shared by every face drawing them. The cell editor drags sizes and pitches, so each drag step may make a
// new entry: past `max` entries the least recently used ones that no mounted mesh holds are disposed. An entry still
// held is never disposed, however many there are.
//
// A mesh asks for its value while rendering and holds it in an effect after the commit, so in between nobody holds it.
// Entries are therefore only swept once they have gone a whole settle unused: every get, hold and release stamps an
// entry with the current generation, and the generation moves on once per SETTLE_MS (a timer, started whenever a
// cache is over its size). An entry is swept only when nobody holds it and its stamp is two generations old, so at
// least one full SETTLE_MS has passed since anyone asked for it, held it or let it go: a commit's effects have long
// run by then, and StrictMode's release-then-hold of a mounted entry stamps it on the release. Until then a burst of
// new entries (a first render) keeps more than `max`; they are swept at the settle after next.
//
// So a value handed out is never disposed before its mesh can hold it. Should a hold still come for a value already
// swept (a render committed more than a whole settle after it ran), it does not fail silently: the value is taken back
// under a key of its own, held, and a warning says so once. Never under its old key: its dispose callback has run by
// then (a material variant's owner has dropped its follow record), so the next get for that key must make a fresh value
// rather than hand out the stale one. three recovers a disposed geometry or texture (it uploads it again when drawn).

/** How often the generation moves on, milliseconds. */
export const SETTLE_MS = 500

let generation = 0
let timer: ReturnType<typeof setTimeout> | null = null
const caches = new Set<HeldCache<unknown>>()

/**
 * Moves every cache on one generation and sweeps what has gone unused for a whole settle. The timer calls it; tests
 * call it to stand for time passing.
 */
export function settleHeldCaches(): void {
  generation++
  let again = false
  for (const cache of caches) again = cache.sweep() || again
  if (again) scheduleSettle()
}

function scheduleSettle(): void {
  if (timer !== null || typeof setTimeout !== 'function') return
  timer = setTimeout(() => {
    timer = null
    settleHeldCaches()
  }, SETTLE_MS)
}

interface Entry<V> {
  value: V
  holders: number
  /** the generation it was last asked for, held or let go in */
  stamp: number
}

export class HeldCache<V> {
  /** oldest use first */
  private readonly entries = new Map<string, Entry<V>>()
  private readonly keys = new Map<V, string>()
  /** values swept, by their key then, so a late hold can take one back */
  private readonly swept = new WeakMap<object, string>()
  /** how many late holds took a swept value back, for the tests */
  readopted = 0
  private warned = false

  constructor(
    readonly max: number,
    private readonly dispose: (value: V) => void,
  ) {
    caches.add(this as HeldCache<unknown>)
  }

  /** The value under `key`, made by `make` the first time; counts as a use. */
  get(key: string, make: () => V): V {
    let entry = this.entries.get(key)
    if (entry) this.entries.delete(key)
    else {
      entry = { value: make(), holders: 0, stamp: generation }
      this.keys.set(entry.value, key)
    }
    entry.stamp = generation
    this.entries.set(key, entry)
    this.sweep()
    return entry.value
  }

  /** Marks a value as in use until the returned release is called (once). A value this cache never made is ignored. */
  hold(value: V): () => void {
    const entry = this.entryOf(value)
    if (!entry) return () => {}
    entry.holders++
    entry.stamp = generation
    let released = false
    return () => {
      if (released) return
      released = true
      entry.holders--
      // Let go now, held again in a moment (StrictMode, a key change): it counts as a use.
      entry.stamp = generation
      this.sweep()
    }
  }

  /** A value's entry; a value swept before its late hold is taken back. */
  private entryOf(value: V): Entry<V> | undefined {
    const key = this.keys.get(value)
    if (key !== undefined) return this.entries.get(key)
    const old = typeof value === 'object' && value !== null ? this.swept.get(value) : undefined
    if (old === undefined) return undefined
    this.readopted++
    if (!this.warned) {
      this.warned = true
      console.warn('A pattern part, material or texture was held after it was let go; it is kept again.')
    }
    // A key no get asks for: the late holder keeps it until it lets go, and the next get under `old` makes a fresh value.
    const free = `${old}#late${this.readopted}`
    const entry: Entry<V> = { value, holders: 0, stamp: generation }
    this.entries.set(free, entry)
    this.keys.set(value, free)
    return entry
  }

  /**
   * Disposes the least recently used entries nobody holds and nobody has used for a whole settle, while there are more
   * than `max`. True when it is still over `max` with entries that will be sweepable later (a settle is due).
   */
  sweep(): boolean {
    if (this.entries.size <= this.max) return false
    let waiting = false
    for (const [key, entry] of this.entries) {
      if (this.entries.size <= this.max) return false
      if (entry.holders > 0) continue
      if (entry.stamp > generation - 2) {
        waiting = true
        continue
      }
      this.entries.delete(key)
      this.keys.delete(entry.value)
      if (typeof entry.value === 'object' && entry.value !== null) this.swept.set(entry.value, key)
      this.dispose(entry.value)
    }
    if (waiting) scheduleSettle()
    return waiting
  }

  get size(): number {
    return this.entries.size
  }

  has(value: V): boolean {
    return this.keys.has(value)
  }
}
