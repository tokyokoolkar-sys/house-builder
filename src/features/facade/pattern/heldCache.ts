// v36 (SPEC v36 rule 7): a bounded cache of things that hold GPU memory (part geometries, sheet materials, hole
// textures), shared by every face drawing them. The cell editor drags sizes and pitches, so each drag step may make a
// new entry: past `max` entries the least recently used ones that no mounted mesh holds are disposed. An entry still
// held is never disposed, however many there are.
export class HeldCache<V> {
  /** oldest use first */
  private readonly entries = new Map<string, { value: V; holders: number }>()
  private readonly keys = new Map<V, string>()

  constructor(
    readonly max: number,
    private readonly dispose: (value: V) => void,
  ) {}

  /** The value under `key`, made by `make` the first time; counts as a use. */
  get(key: string, make: () => V): V {
    let entry = this.entries.get(key)
    if (entry) this.entries.delete(key)
    else {
      entry = { value: make(), holders: 0 }
      this.keys.set(entry.value, key)
    }
    this.entries.set(key, entry)
    // Not the one just asked for: its mesh holds it only once it mounts.
    if (this.entries.size > this.max) this.sweep(key)
    return entry.value
  }

  /** Marks a value as in use until the returned release is called (once); a value not kept here is ignored. */
  hold(value: V): () => void {
    const key = this.keys.get(value)
    const entry = key === undefined ? undefined : this.entries.get(key)
    if (!entry) return () => {}
    entry.holders++
    let released = false
    return () => {
      if (released) return
      released = true
      entry.holders--
      if (this.entries.size > this.max) this.sweep()
    }
  }

  /** Disposes the least recently used entries nobody holds (but `spare`), while there are more than `max`. */
  private sweep(spare?: string): void {
    for (const [key, entry] of this.entries) {
      if (this.entries.size <= this.max) return
      if (entry.holders > 0 || key === spare) continue
      this.entries.delete(key)
      this.keys.delete(entry.value)
      this.dispose(entry.value)
    }
  }

  get size(): number {
    return this.entries.size
  }

  has(value: V): boolean {
    return this.keys.has(value)
  }
}
