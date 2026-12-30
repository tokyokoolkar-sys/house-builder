// What the Railing tool lays next, and "Railing on free edges" with it: the picture in the hand and the height used last, kept in this browser
// under its own key and never in the house file (SPEC v55 rule 49, v57 rule 9).
import { create } from 'zustand'
import { RAILING_HEIGHT } from '../../core/constants'
import { keep, keptText } from '../../core/kept'
import type { Railing, RailingKind } from '../../core/types'
import { clampRailingHeight, heldRailingHeight, isFence, RAILING_HEIGHT_STEP, SCREEN_HEIGHT } from './railingKinds'
import { kindOfLook, RAILING_LOOKS, type RailingLook } from './railingLook'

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

export const useRailingSettings = create<RailingSettings>()(() => readRailingSettings(keptText(RAILING_KEY)))

useRailingSettings.subscribe((settings) => keep(RAILING_KEY, settings))

/** Railings, fences and screens are each as high as is usual for them. */
const sortOf = (kind: RailingKind) => (kind === 'screen' ? 'screen' : isFence(kind) ? 'fence' : 'railing')

/**
 * SPEC v57 rule 9: as high as a railing was made by hand is the next of its sort; its look is the picture's to give. Not after one that
 * follows another part: its height is that part's.
 */
export function rememberRailing({ kind, height, follower }: Railing): void {
  const { look } = useRailingSettings.getState()
  if (follower === undefined && sortOf(kind) === sortOf(kindOfLook(look))) useRailingSettings.setState({ height: heldRailingHeight(height, kindOfLook(look)) })
}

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
