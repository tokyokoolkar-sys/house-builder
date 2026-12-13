// The meter's numbers (SPEC v21 rule 2): the last frames' render work, as a median and a 95th percentile. Pure.

/** the frames the meter keeps */
export const METER_FRAMES = 120
/** the report is published at most this often, in ms: a steady read, not a flicker */
export const PUBLISH_MS = 250

export interface Spread {
  median: number
  p95: number
}

/** The last `size` samples. Once full, a new one replaces the oldest. */
export class SampleWindow {
  private readonly samples: number[] = []
  private next = 0

  constructor(readonly size: number = METER_FRAMES) {}

  push(value: number): void {
    if (this.samples.length < this.size) this.samples.push(value)
    else this.samples[this.next] = value
    this.next = (this.next + 1) % this.size
  }

  /** The samples, oldest first. */
  values(): number[] {
    return [...this.samples.slice(this.next), ...this.samples.slice(0, this.next)]
  }

  get count(): number {
    return this.samples.length
  }
}

/** The middle sample; of an even count, the mean of the two in the middle. Undefined for none. */
export function median(values: readonly number[]): number | undefined {
  if (values.length === 0) return undefined
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/** The nearest-rank percentile: the sample at rank ceil(p * n) in order. Undefined for none. */
export function percentile(values: readonly number[], p: number): number | undefined {
  if (values.length === 0) return undefined
  const sorted = [...values].sort((a, b) => a - b)
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil(p * sorted.length)))
  return sorted[rank - 1]
}

/** The median and the 95th percentile of the samples; null when there are none. */
export function summarise(values: readonly number[]): Spread | null {
  const middle = median(values)
  const tail = percentile(values, 0.95)
  return middle === undefined || tail === undefined ? null : { median: middle, p95: tail }
}
