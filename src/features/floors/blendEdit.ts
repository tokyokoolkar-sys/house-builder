// v46 (SPEC v46 rule 17): Smooth blend and Roundness on a floor's card and a flat roof's, one undo step per change.
import { ROUNDNESS_DEFAULT, ROUNDNESS_MAX, ROUNDNESS_STEP } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { Id } from '../../core/types'
import { useUI } from '../../core/ui'
import { commitRoof } from '../roofs/edit'
import { FLAT_ROOFS_ONLY, type SmoothPart } from './smoothEdit'
import type { Blend } from './roundness'

export const BLEND_ON = 'Smooth blend on'
export const BLEND_OFF = 'Smooth blend off'
export const ROUNDNESS_LABEL = 'Roundness'

/** A Roundness as stored: within 0..ROUNDNESS_MAX, on the stepper's 5 cm steps. */
export const roundnessValue = (metres: number): number =>
  Number(Math.min(ROUNDNESS_MAX, Math.max(0, Math.round(metres / ROUNDNESS_STEP) * ROUNDNESS_STEP)).toFixed(6)) + 0

/** Sets what `change` gives on the part, as one step named `label`; nothing when it changes nothing. A pitched roof says why not. */
function commitBlend(kind: SmoothPart, id: Id, label: string, change: (blend: Blend) => Blend): void {
  const { doc, commit } = useHouse.getState()
  const part = kind === 'roof' ? doc.roofs[id] : doc.floors[id]
  if (!part) return
  if (kind === 'roof' && doc.roofs[id].style !== 'flat') return useUI.getState().toast(FLAT_ROOFS_ONLY)
  const next = change({ smoothBlend: part.smoothBlend, roundness: part.roundness })
  if (next.smoothBlend === part.smoothBlend && next.roundness === part.roundness) return
  const apply = <T extends Blend>(to: T): T => {
    const out = { ...to, ...next }
    if (!out.smoothBlend) delete out.smoothBlend
    if (out.roundness === undefined) delete out.roundness
    return out
  }
  if (kind === 'roof') return commitRoof(label, doc.roofs[id], apply(doc.roofs[id]))
  commit(label, (draft) => {
    draft.floors[id] = apply(draft.floors[id])
  })
}

/** Smooth blend on or off. Off keeps the Roundness, so on again rounds as before. */
export function setSmoothBlend(kind: SmoothPart, id: Id, on: boolean): void {
  commitBlend(kind, id, on ? BLEND_ON : BLEND_OFF, (blend) => ({ ...blend, smoothBlend: on ? true : undefined }))
}

/** The Roundness, metres (rounded to the stepper's steps, within 0..ROUNDNESS_MAX). */
export function setRoundness(kind: SmoothPart, id: Id, metres: number): void {
  const value = roundnessValue(metres)
  commitBlend(kind, id, ROUNDNESS_LABEL, (blend) => ((blend.roundness ?? ROUNDNESS_DEFAULT) === value ? blend : { ...blend, roundness: value }))
}
