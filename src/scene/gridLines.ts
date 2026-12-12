// Where the build grid's lines fall (SPEC v9 Q16). Pure.

/** Whether `v` is a whole number of `step`s from the lot's centre, where the grid snaps (core/snap `snapToGrid`). */
function onStep(v: number, step: number): boolean {
  const steps = v / step
  return Math.abs(steps - Math.round(steps)) < 1e-6
}

/**
 * Every `step` metres across one axis of the lot, from -half to half, leaving out the places a line every `skip`
 * metres already takes. v19: the lines fall where the grid snaps, whole steps from the centre; on a lot whose half is
 * whole steps (the 24 m lot, at every grid size) they run edge to edge as before.
 */
export function gridLines(half: number, step: number, skip?: number): number[] {
  const lines: number[] = []
  // Counted, not summed, so a 0.1 m step does not drift off the lot's far edge.
  const first = Math.ceil(-half / step - 1e-6)
  const last = Math.floor(half / step + 1e-6)
  for (let i = first; i <= last; i++) {
    const v = Math.round(i * step * 1e9) / 1e9 + 0
    if (skip === undefined || !onStep(v, skip)) lines.push(v)
  }
  return lines
}
