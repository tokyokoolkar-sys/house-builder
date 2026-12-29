// What dragging an opening's head, sill or rise arrow asks for (SPEC v7 Q2, v57 rule 16). Pure; the rules still decide (specProblem).
import { openingShape } from '../../core/openingShape'
import type { OpeningSpec } from '../../core/types'
import { fitShape } from './resize'
import { patchSpec, rounded } from './spec'

/** The spec with its head (the top of the hole) at `top` metres: the height changes, the sill stays. A round one stays round. */
export const withHead = (spec: OpeningSpec, top: number): OpeningSpec => fitShape(spec, { ...spec, height: rounded(top - spec.sill) }, 'top')

/** The spec with its sill at `sill` metres: the head stays, so the height grows as the sill goes down. */
export const withSill = (spec: OpeningSpec, sill: number): OpeningSpec =>
  fitShape(spec, { ...spec, sill: rounded(sill), height: rounded(spec.sill + spec.height - sill) }, 'bottom')

/** Only glass and bare holes have a sill to move: doors stand on the floor. */
export const hasSillArrow = (spec: Pick<OpeningSpec, 'fill'>): boolean => spec.fill === 'glass' || spec.fill === 'none'

/** An arch by how high it rises, its size kept; what is no arch has no rise. */
export const withRise = (spec: OpeningSpec, rise: number): OpeningSpec => (openingShape(spec) === 'arch' ? patchSpec(spec, { rise: rounded(rise) }) : spec)

/** v57 rule 14: a typed height, as the old card gave it: a round one's is its diameter. */
export const ofHeight = (spec: OpeningSpec, height: number): OpeningSpec =>
  patchSpec(spec, openingShape(spec) === 'round' ? { width: height, height } : { height })

/** v57 rule 14: a typed height above the floor moves it there, as the old card did; its own height stays. */
export const ofSill = (spec: OpeningSpec, sill: number): OpeningSpec => (hasSillArrow(spec) ? patchSpec(spec, { sill }) : spec)
