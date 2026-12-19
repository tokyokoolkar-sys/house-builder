// v15 track R: the railing tool's card settings, the kind and height of the next railing placed. Kept here, not in
// core/ui, which the railing feature does not own.
import { create } from 'zustand'
import { RAILING_HEIGHT, RAILING_MIN } from '../../core/constants'
import type { RailingKind } from '../../core/types'
import { railingMax, SCREEN_HEIGHT } from './railingKinds'

export interface RailingSettings {
  kind: RailingKind
  height: number
}

export const RAILING_HEIGHT_STEP = 0.05

export const useRailingSettings = create<RailingSettings>()(() => ({ kind: 'bars', height: RAILING_HEIGHT }))

/** v42 (SPEC v42 R6): how the tool places a railing: point by point, or along a whole edge with one click. */
export type RailingMode = 'points' | 'edge'
export const useRailingMode = create<{ mode: RailingMode }>()(() => ({ mode: 'points' }))

/** A height in RAILING_MIN..railingMax(kind) (v19: a fence goes higher), in 0.05 steps as the card shows them. */
export const clampRailingHeight = (height: number, kind: RailingKind): number =>
  // Divided by the steps per metre (20, exact), so 2.4 comes out 2.4, not 2.4000000000000004.
  Math.min(railingMax(kind), Math.max(RAILING_MIN, Math.round(height / RAILING_HEIGHT_STEP) / Math.round(1 / RAILING_HEIGHT_STEP)))

/**
 * The tool's next railing after its kind is picked: the height held to the kind; v36: a screen starts at SCREEN_HEIGHT,
 * and a kind picked after a screen comes down to its own maximum.
 */
export const pickedKind = (settings: RailingSettings, kind: RailingKind): RailingSettings => ({
  kind,
  height: clampRailingHeight(kind === 'screen' && settings.kind !== 'screen' ? SCREEN_HEIGHT : settings.height, kind),
})

/** One step up or down from a height, clamped for the kind. */
export const stepRailingHeight = (height: number, direction: 1 | -1, kind: RailingKind): number =>
  clampRailingHeight(height + direction * RAILING_HEIGHT_STEP, kind)
