// Where the build grid's lines fall (SPEC v9 Q16). Pure.
import { LOT_HALF, LOT_SIZE } from '../core/constants'

/** Whether `v` is a whole number of `step`s from the lot's edge. */
function onStep(v: number, step: number): boolean {
  const steps = (v + LOT_HALF) / step
  return Math.abs(steps - Math.round(steps)) < 1e-6
}

/**
 * Every `step` metres across the lot from its edge, edge to edge, leaving out the places a line
 * every `skip` metres already takes.
 */
export function gridLines(step: number, skip?: number): number[] {
  const lines: number[] = []
  // Counted, not summed, so a 0.1 m step does not drift off the lot's far edge.
  for (let i = 0; i <= Math.round(LOT_SIZE / step); i++) {
    const v = Math.round((-LOT_HALF + i * step) * 1e9) / 1e9
    if (skip === undefined || !onStep(v, skip)) lines.push(v)
  }
  return lines
}
