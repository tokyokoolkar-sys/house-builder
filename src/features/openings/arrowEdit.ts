// What dragging an opening's head or sill arrow asks for (SPEC v7 Q2). Pure; the rules still decide (specProblem).
import type { OpeningSpec } from '../../core/types'
import { rounded } from './spec'

/** The spec with its head (the top of the hole) at `top` metres: the height changes, the sill stays. */
export const withHead = (spec: OpeningSpec, top: number): OpeningSpec => ({ ...spec, height: rounded(top - spec.sill) })

/** The spec with its sill at `sill` metres: the head stays, so the height grows as the sill goes down. */
export const withSill = (spec: OpeningSpec, sill: number): OpeningSpec => ({
  ...spec,
  sill: rounded(sill),
  height: rounded(spec.sill + spec.height - sill),
})

/** Only glass and bare holes have a sill to move: doors stand on the floor. */
export const hasSillArrow = (spec: Pick<OpeningSpec, 'fill'>): boolean => spec.fill === 'glass' || spec.fill === 'none'
