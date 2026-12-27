// What the Railing tool lays next, and "Railing on free edges" with it: the look and height used last, kept in this browser under
// its own key and never in the house file (SPEC v55 rule 49).
import { create } from 'zustand'
import { RAILING_HEIGHT } from '../../core/constants'
import type { Railing, RailingKind } from '../../core/types'
import { clampRailingHeight, heldRailingHeight, RAILING_HEIGHT_STEP, SCREEN_HEIGHT } from './railingKinds'
import { kindOfLook, lookOf, RAILING_LOOKS, type RailingLook } from './railingLook'

export interface RailingSettings {
  look: RailingLook
  height: number
}

export const RAILING_KEY = 'house-builder:railing'

/** v55: the very first railing. */
export const FIRST_RAILING: RailingSettings = { look: 'classic', height: RAILING_HEIGHT }

/** What was kept, field by field: one that says nothing sensible is left out. */
export function readRailingSettings(text: string | null): RailingSettings {
  let kept: Partial<Record<keyof RailingSettings, unknown>> | null
  try {
    kept = JSON.parse(text ?? 'null')
  } catch {
    kept = null
  }
  const look = RAILING_LOOKS.find((one) => one === kept?.look) ?? FIRST_RAILING.look
  const height = typeof kept?.height === 'number' ? kept.height : FIRST_RAILING.height
  return { look, height: heldRailingHeight(height, kindOfLook(look)) }
}

/** Merely touching localStorage can throw (some browsers block it): then the first railing it is, for this page. */
function keptText(): string | null {
  try {
    return globalThis.localStorage?.getItem(RAILING_KEY) ?? null
  } catch {
    return null
  }
}

export const useRailingSettings = create<RailingSettings>()(() => readRailingSettings(keptText()))

useRailingSettings.subscribe((settings) => {
  try {
    globalThis.localStorage?.setItem(RAILING_KEY, JSON.stringify(settings))
  } catch {
    // Not kept: the tool still remembers for this page.
  }
})

/**
 * SPEC v55 rule 49: a railing just changed by hand is what the tool lays next, as a changed stair is the Stair tool's. Not one
 * that follows another part: its look and height are that part's.
 */
export function rememberRailing(railing: Railing): void {
  if (railing.follower === undefined) useRailingSettings.setState({ look: lookOf(railing), height: railing.height })
}

/** v42 (SPEC v42 R6): how the tool places a railing: point by point, or along a whole edge with one click. */
export type RailingMode = 'points' | 'edge'
export const useRailingMode = create<{ mode: RailingMode }>()(() => ({ mode: 'points' }))

/**
 * The tool's next railing after its look is picked: the height held to the kind; v36: a screen starts at SCREEN_HEIGHT,
 * and a kind picked after a screen comes down to its own maximum.
 */
export function pickedLook(settings: RailingSettings, look: RailingLook): RailingSettings {
  const kind = kindOfLook(look)
  return { look, height: heldRailingHeight(kind === 'screen' && kindOfLook(settings.look) !== 'screen' ? SCREEN_HEIGHT : settings.height, kind) }
}

/** One step up or down from a height, clamped for the kind. */
export const stepRailingHeight = (height: number, direction: 1 | -1, kind: RailingKind): number =>
  clampRailingHeight(height + direction * RAILING_HEIGHT_STEP, kind)
