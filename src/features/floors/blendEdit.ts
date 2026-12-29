// v46 (SPEC v46 rule 17): Smooth blend and Roundness on a floor's card and a flat roof's, one undo step per change.
import { ROUNDNESS_DEFAULT, ROUNDNESS_MAX, ROUNDNESS_STEP } from '../../core/constants'
import { patched, type Ids } from '../../core/editEach'
import { editParts, type SmoothPart } from './smoothEdit'
import type { Blend } from './roundness'

export const BLEND_ON = 'Smooth blend on'
export const BLEND_OFF = 'Smooth blend off'
export const ROUNDNESS_LABEL = 'Roundness'

/** A Roundness as stored: within 0..ROUNDNESS_MAX, on the stepper's 5 cm steps. */
export const roundnessValue = (metres: number): number =>
  Number(Math.min(ROUNDNESS_MAX, Math.max(0, Math.round(metres / ROUNDNESS_STEP) * ROUNDNESS_STEP)).toFixed(6)) + 0

/** Sets what `change` gives on each, as one step named `label`; nothing when it changes nothing. A pitched roof says why not. */
const commitBlend = (kind: SmoothPart, ids: Ids, label: string, change: (blend: Blend) => Blend): void =>
  void editParts(kind, label, ids, (own) => {
    const { smoothBlend, roundness } = change({ smoothBlend: own.smoothBlend, roundness: own.roundness })
    return patched(own, { smoothBlend: smoothBlend || undefined, roundness } as Partial<typeof own>)
  })

/** Smooth blend on or off. Off keeps the Roundness, so on again rounds as before. */
export function setSmoothBlend(kind: SmoothPart, ids: Ids, on: boolean): void {
  commitBlend(kind, ids, on ? BLEND_ON : BLEND_OFF, (blend) => ({ ...blend, smoothBlend: on ? true : undefined }))
}

/** The Roundness, metres (rounded to the stepper's steps, within 0..ROUNDNESS_MAX). */
export function setRoundness(kind: SmoothPart, ids: Ids, metres: number): void {
  const value = roundnessValue(metres)
  commitBlend(kind, ids, ROUNDNESS_LABEL, (blend) => ((blend.roundness ?? ROUNDNESS_DEFAULT) === value ? blend : { ...blend, roundness: value }))
}
