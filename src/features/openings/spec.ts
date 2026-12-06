// Changes to what an opening is, apart from where it sits. Pure, so both cards and the tests agree.
import {
  DOOR_MAX_HEIGHT,
  DOOR_MIN_HEIGHT,
  OPENING_MIN_SIZE,
  OPENING_PRESETS,
  OPENING_PRESETS_LIST,
  OPENING_SIZE_STEP,
} from '../../core/constants'
import type { HouseDoc, OpeningPreset, OpeningSpec, Wall } from '../../core/types'
import { bendsWithWall } from '../walls'
import { openingTopFor } from './limit'
import { DOOR_MIN_WIDTH } from './placement'

// The one rule for which openings follow a curve lives with the wall's maths; the opening rules read it from here.
export { bendsWithWall }

/** Drops float noise, so 0.8 + 0.1 is stored and compared as 0.9. */
export const rounded = (metres: number): number => Math.round(metres * 1e6) / 1e6

/** One press of a size stepper. */
export const stepped = (value: number, direction: 1 | -1): number => rounded(value + direction * OPENING_SIZE_STEP)

/**
 * The spec with the patch applied. Choosing a door fill also moves the hole into
 * the door limits: nobody picking "Door" on a window means a refusal. Any other
 * change is left as asked, for the rules to accept or refuse.
 */
export function patchSpec(spec: OpeningSpec, patch: Partial<OpeningSpec>): OpeningSpec {
  const next = { ...spec, ...patch }
  const { fill } = patch
  if (fill !== 'door' && fill !== 'doubleDoor') return next
  return {
    ...next,
    sill: 0,
    height: Math.min(DOOR_MAX_HEIGHT, Math.max(DOOR_MIN_HEIGHT, next.height)),
    width: Math.max(DOOR_MIN_WIDTH[fill], next.width),
  }
}

function sameLook(a: OpeningSpec, b: OpeningSpec): boolean {
  if (a.fill !== b.fill || a.width !== b.width || a.height !== b.height || a.sill !== b.sill) return false
  // Style and panes show only in glass.
  return a.fill !== 'glass' || (a.style === b.style && a.panes.across === b.panes.across && a.panes.down === b.panes.down)
}

/** The preset this spec still is, or null once it has been changed. */
export function presetOf(spec: OpeningSpec): OpeningPreset | null {
  return OPENING_PRESETS_LIST.find((preset) => sameLook(OPENING_PRESETS[preset], spec)) ?? null
}

/**
 * What the tool places on this wall: the glass wall preset, still as the preset made it, rises to the wall's top.
 * Any other preset, or a glass wall the card has since changed, is placed as it is.
 */
export function fitToWall(doc: HouseDoc, wall: Wall, preset: OpeningPreset, spec: OpeningSpec): OpeningSpec {
  const nominal = OPENING_PRESETS[preset]
  if (preset !== 'glassWall' || !sameLook(nominal, spec)) return spec
  return { ...spec, height: rounded(Math.max(OPENING_MIN_SIZE, openingTopFor(doc, wall) - spec.sill)) }
}
