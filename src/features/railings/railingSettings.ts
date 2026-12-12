// v15 track R: the railing tool's card settings, the kind and height of the next railing placed. Kept here, not in
// core/ui, which the railing feature does not own.
import { create } from 'zustand'
import { RAILING_HEIGHT, RAILING_MIN } from '../../core/constants'
import type { RailingKind } from '../../core/types'
import { railingMax } from './railingKinds'

export interface RailingSettings {
  kind: RailingKind
  height: number
}

export const RAILING_HEIGHT_STEP = 0.05

export const useRailingSettings = create<RailingSettings>()(() => ({ kind: 'bars', height: RAILING_HEIGHT }))

/** A height in RAILING_MIN..railingMax(kind) (v19: a fence goes higher), in 0.05 steps as the card shows them. */
export const clampRailingHeight = (height: number, kind: RailingKind): number =>
  Math.min(railingMax(kind), Math.max(RAILING_MIN, Math.round(height / RAILING_HEIGHT_STEP) * RAILING_HEIGHT_STEP))

/** One step up or down from a height, clamped for the kind. */
export const stepRailingHeight = (height: number, direction: 1 | -1, kind: RailingKind): number =>
  clampRailingHeight(height + direction * RAILING_HEIGHT_STEP, kind)
