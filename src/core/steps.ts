// v57: work that is done a step at a time, some of it in each picture, and hands over what it made at its end. The same work can be
// done all at once, so there is one way it is made and never two results.
export type Steps<T> = Generator<void, T, void>

/** All of it, now. */
export function atOnce<T>(steps: Steps<T>): T {
  for (;;) {
    const { done, value } = steps.next()
    if (done) return value
  }
}

/** As much of it as `ms` has room for, a step at least; what it made once it is through, else null. */
export function forAWhile<T>(steps: Steps<T>, ms: number): { made: T } | null {
  const end = performance.now() + ms
  do {
    const { done, value } = steps.next()
    if (done) return { made: value }
  } while (performance.now() < end)
  return null
}
