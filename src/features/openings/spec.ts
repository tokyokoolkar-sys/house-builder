// Changes to what an opening is, apart from where it sits. Pure, so both cards and the tests agree.
import {
  DOOR_MAX_HEIGHT,
  DOOR_MIN_HEIGHT,
  NEW_DOOR_MAX_HEIGHT,
  OPENING_MIN_SIZE,
  OPENING_PRESETS,
  OPENING_PRESETS_LIST,
  OPENING_SIZE_STEP,
  ROUND_MAX,
  ROUND_MIN,
} from '../../core/constants'
import { archRise, openingShape } from '../../core/openingShape'
import type { HouseDoc, OpeningPreset, OpeningShape, OpeningSpec, Wall } from '../../core/types'
import { bendsWithWall } from '../walls'
import { openingTopFor } from './limit'
import { DOOR_MIN_WIDTH, DOORS_ARE_RECT_OR_ARCH } from './placement'

export { DOORS_ARE_RECT_OR_ARCH }

// The one rule for which openings follow a curve lives with the wall's maths; the opening rules read it from here.
export { bendsWithWall }

/** Drops float noise, so 0.8 + 0.1 is stored and compared as 0.9. */
export const rounded = (metres: number): number => Math.round(metres * 1e6) / 1e6

/** One press of a size stepper. */
export const stepped = (value: number, direction: 1 | -1): number => rounded(value + direction * OPENING_SIZE_STEP)

/**
 * The spec with the patch applied. Choosing a door fill also moves the hole into
 * the door limits: nobody picking "Door" on a window means a refusal. Any other
 * change is left as asked, for the rules to accept or refuse. v16: a shape in the
 * patch reshapes the spec (withShape), and an arch's rise is pulled back into its
 * limits after every edit (an absent one stays absent: a semicircle).
 */
export function patchSpec(spec: OpeningSpec, patch: Partial<OpeningSpec>): OpeningSpec {
  const { fill, shape } = patch
  // v16: a door is never round, so a door fill on a round opening makes it a rectangle first (SPEC v16 rule 5).
  const reshaped = shape !== undefined ? withShape(spec, shape) : doorMakesRect(spec, patch) ? withShape(spec, 'rect') : spec
  const rest = { ...patch }
  delete rest.shape
  const next = fitRise({ ...reshaped, ...rest })
  if (fill !== 'door' && fill !== 'doubleDoor') return next
  // v56: a door keeps its height when its leaves change; a tall window becomes a door no taller than before v56, and so
  // never one its own storey has no room for.
  const tallest = spec.fill === 'door' || spec.fill === 'doubleDoor' ? DOOR_MAX_HEIGHT : NEW_DOOR_MAX_HEIGHT
  return fitRise({
    ...next,
    sill: 0,
    height: Math.min(tallest, Math.max(DOOR_MIN_HEIGHT, next.height)),
    width: Math.max(DOOR_MIN_WIDTH[fill], next.width),
  })
}

/** Whether choosing `fill` on this spec turns a round opening into a rectangle (the card says so in a toast). */
export const doorMakesRect = (spec: OpeningSpec, patch: Partial<OpeningSpec>): boolean =>
  (patch.fill === 'door' || patch.fill === 'doubleDoor') && openingShape(spec) === 'round' && patch.shape === undefined


/**
 * What a card edit asks for, and the toast it shows (SPEC v16 rule 5): a door fill on a round opening makes it a
 * rectangle in the same edit, and a door asked to be round stays as it is.
 */
export function cardPatch(spec: OpeningSpec, patch: Partial<OpeningSpec>): { spec: OpeningSpec; toast: string | null } {
  const isDoor = (fill: OpeningSpec['fill']) => fill === 'door' || fill === 'doubleDoor'
  if (patch.shape === 'round' && isDoor(patch.fill ?? spec.fill)) return { spec, toast: DOORS_ARE_RECT_OR_ARCH }
  return { spec: patchSpec(spec, patch), toast: doorMakesRect(spec, patch) ? DOORS_ARE_RECT_OR_ARCH : null }
}

/**
 * An arch's rise pulled back into its limits after its width or height changed; other shapes carry none. An absent
 * rise stays absent, so a semicircle stays one as it is widened, until the user sets a rise.
 */
function fitRise(spec: OpeningSpec): OpeningSpec {
  if (openingShape(spec) !== 'arch' || spec.rise === undefined) {
    if (spec.rise === undefined) return spec
    const rest = { ...spec }
    delete rest.rise
    return rest
  }
  return { ...spec, rise: rounded(archRise(spec)) }
}

/**
 * The spec as `shape`, keeping its width, sill and top where it can (SPEC v16 rule 5): a round opening takes the
 * smaller of width and height as its diameter and keeps its centre's height, unless that would put it below the floor.
 * A rectangle has no shape field, as before v16.
 */
export function withShape(spec: OpeningSpec, shape: OpeningShape): OpeningSpec {
  const rest = { ...spec }
  delete rest.shape
  delete rest.rise
  if (shape === 'rect') return rest
  if (shape === 'arch') return fitRise({ ...rest, shape })
  const diameter = rounded(Math.min(ROUND_MAX, Math.max(ROUND_MIN, Math.min(spec.width, spec.height))))
  const centre = spec.sill + spec.height / 2
  return { ...rest, shape, width: diameter, height: diameter, sill: rounded(Math.max(0, centre - diameter / 2)) }
}

/** A round opening's width and height are one diameter: an edit of either sets both, the sill kept. */
export const diameterPatch = (diameter: number): Partial<OpeningSpec> => ({ width: diameter, height: diameter })

function sameLook(a: OpeningSpec, b: OpeningSpec): boolean {
  if (a.fill !== b.fill || a.width !== b.width || a.height !== b.height || a.sill !== b.sill) return false
  if (openingShape(a) !== openingShape(b) || archRise(a) !== archRise(b)) return false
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
