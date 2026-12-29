// v57 (SPEC v57 rules 8 to 10): which picture an opening in a wall is, worked out from what it is, and what a picture makes of it. Pure.
import { DEFAULT_GLASS, OPENING_MIN_SIZE } from '../../core/constants'
import { glassFixed, openingShape } from '../../core/openingShape'
import type { HouseDoc, Id, Opening, OpeningSpec, Wall } from '../../core/types'
import { DOOR_PICTURES, DOOR_SPECS, WINDOW_PICTURES, WINDOW_SPECS, type DoorLook, type WindowLook } from '../bar/partPictures'
import type { Picture } from '../bar/pictures'
import { cornerSides, placedOf, type Asked } from './changed'
import { endsAtCorners } from './cornerEnd'
import { openingTopFor } from './limit'
import { patchSpec, rounded } from './spec'

/** The two names of the row one tool has. */
export type OpeningPart = 'door' | 'window'
/** Doors and windows both have a Glass and an Arch: a look says whose it is. */
export type OpeningLook = `door:${DoorLook}` | `window:${WindowLook}`

export const partOfLook = (look: OpeningLook): OpeningPart => (look.startsWith('door:') ? 'door' : 'window')
export const specOfLook = (look: OpeningLook): OpeningSpec => {
  const [part, name] = look.split(':')
  return part === 'door' ? DOOR_SPECS[name as DoorLook] : WINDOW_SPECS[name as WindowLook]
}

/** What of an opening its picture goes by. */
export type Seen = OpeningSpec & Pick<Opening, 'glass' | 'glazing'>

/** this near counts as on the floor, and as up to the top, metres */
const TOUCHES = 0.01
const ratio = ({ width, height }: OpeningSpec) => Math.log(width / height)
/** halfway from the one picture to the other */
const TALL = (ratio(WINDOW_SPECS.tall) + ratio(WINDOW_SPECS.small)) / 2
const WIDE = Math.sqrt(WINDOW_SPECS.small.width * WINDOW_SPECS.wide.width)

/**
 * The picture of any opening a house can hold. A door is what one goes through: a leaf, a way through from the floor, and glass
 * from the floor that slides and does not reach `top`, the highest its wall allows. Everything else is a window, by its shape and then
 * by whether it is tall for its width, and how wide.
 */
/** v57 (SPEC v57 rule 39): glass on the floor slides from this size up, a sliding door being at least this high and this wide. */
const SLIDES_FROM = { width: 0.6, height: 1.6 }

/** Glass that can slide: not fixed, not of glass blocks, and at least SLIDES_FROM big. */
const canSlide = (opening: Seen): boolean =>
  !glassFixed(opening) && (opening.glass ?? DEFAULT_GLASS).pattern !== 'blocks' && opening.height >= SLIDES_FROM.height - 1e-6 && opening.width >= SLIDES_FROM.width - 1e-6

export function lookOf(opening: Seen, top: number): OpeningLook {
  const { fill, sill, height } = opening
  const shape = openingShape(opening)
  if (shape === 'round') return 'window:round'
  const standing = sill <= TOUCHES
  const wholeWall = fill === 'glass' && standing && sill + height >= top - TOUCHES
  // An arch keeps its own rule (not fixed); a rectangle of glass is a door only when it can slide. A doorway is standing.
  const glassDoor = shape === 'arch' ? !glassFixed(opening) : canSlide(opening)
  const isDoor = fill === 'door' || fill === 'doubleDoor' || (standing && !wholeWall && (fill === 'none' || (fill === 'glass' && glassDoor)))
  if (shape === 'arch') return isDoor ? 'door:arch' : 'window:arch'
  if (isDoor) return fill === 'none' ? 'door:open' : fill === 'glass' ? 'door:glass' : fill === 'doubleDoor' ? 'door:double' : 'door:door'
  if (wholeWall) return 'window:glassWall'
  return ratio(opening) < TALL ? 'window:tall' : opening.width > WIDE ? 'window:wide' : 'window:small'
}

/**
 * v57 (SPEC v57 rule 39): whether it is drawn as a sliding door's panels; `top` as in lookOf. Glass that does not slide, by its
 * setting, its size or its blocks, is a window.
 */
export function hasPanels(opening: Seen, top: number): boolean {
  return lookOf(opening, top) === 'door:glass'
}

/** The same of an opening on its wall in the house: glass on the floor, and the answer of hasPanels. */
export function slidesIn(doc: HouseDoc, wall: Wall, opening: Seen): boolean {
  if (opening.fill !== 'glass' || opening.sill > TOUCHES) return false
  return hasPanels(opening, openingTopFor(doc, wall))
}

/** The highest an opening of this one's wall may reach, as a new glass wall there does. */
const topAt = (doc: HouseDoc, { wallId }: Opening): number => (doc.walls[wallId] ? openingTopFor(doc, doc.walls[wallId]) : Infinity)

/** The same of one in the house; null for one it has no record of (a copy in a repeat). */
export function lookOfOpening(doc: HouseDoc, id: Id): OpeningLook | null {
  const opening = Object.hasOwn(doc.openings, id) ? doc.openings[id] : undefined
  return opening ? lookOf(opening, topAt(doc, opening)) : null
}

/** Glass that slides: what has to be said for that, which for all but blocks is nothing (glassFixed). */
export const sliding = (glass: Opening['glass']): Opening['glazing'] => (glassFixed({ fill: 'glass', glass }) ? 'sliding' : undefined)

const AT_CORNER = 'A window at a corner is straight glass, or a hole'
const KEEPS_WIDTH = 'From corner to corner it keeps its width'

/**
 * The opening as a picture makes it (SPEC v57 rule 9): filling, straight shape, sizes and panes are the picture's, the middle along the wall
 * and all else stay. Arch and Round only shape what is a door or a window already, as the Shape buttons did; of the other sort it
 * becomes the whole picture. The two halves of a corner window stay one: both take it, and the side at the corner stays there. Or why
 * it cannot be that.
 */
export function pictured(doc: HouseDoc, opening: Opening, look: OpeningLook): Asked | string {
  const { spec: own, offset } = placedOf(opening)
  const corner = cornerSides(doc, opening.id)
  const atCorner = corner.start || corner.end
  const shape = openingShape(specOfLook(look))
  if (atCorner && !endsAtCorners(specOfLook(look))) return AT_CORNER
  const top = topAt(doc, opening)
  // v57 (SPEC v57 rule 45): glass blocks never slide, so a door of them comes in clear glass.
  const blocks = look === 'door:glass' && (opening.glass ?? DEFAULT_GLASS).pattern === 'blocks'
  if (shape !== 'rect' && partOfLook(lookOf(opening, top)) === partOfLook(look)) {
    // One that has the shape already keeps how high it rises.
    const shaped = openingShape(own) === shape ? own : patchSpec(own, { shape })
    // Not a round window that stands on the floor: arched, one would walk through it.
    if (lookOf({ ...opening, ...shaped }, top) === look) return { spec: shaped, offset }
  }
  const spec = { ...structuredClone(specOfLook(look)), style: own.style }
  if (look === 'window:glassWall' && Number.isFinite(top)) spec.height = rounded(Math.max(OPENING_MIN_SIZE, top - spec.sill))
  const asked: Asked = { spec, offset, whole: true, ...(look === 'door:glass' && (blocks ? { glass: undefined, glazing: undefined } : { glazing: sliding(opening.glass) })) }
  if (!atCorner) return asked
  if (corner.start && corner.end) {
    spec.width = own.width
    return lookOf({ ...opening, ...asked, ...spec }, top) === look ? asked : KEEPS_WIDTH
  }
  return { ...asked, offset: rounded(offset + ((corner.end ? -1 : 1) * (spec.width - own.width)) / 2) }
}

/** Their names where both sorts stand side by side; under Doors and Windows a short one is enough to read (rule 10). */
const NAMES: Record<OpeningLook, string> = {
  'door:door': 'Door',
  'door:double': 'Double door',
  'door:glass': 'Sliding door',
  'door:arch': 'Arch door',
  'door:open': 'Open doorway',
  'window:small': 'Small window',
  'window:tall': 'Tall window',
  'window:wide': 'Wide window',
  'window:round': 'Round window',
  'window:arch': 'Arch window',
  'window:glassWall': 'Glass wall',
}
const looksOf = (part: OpeningPart): Picture<OpeningLook>[] =>
  (part === 'door' ? DOOR_PICTURES : WINDOW_PICTURES).map(({ look, name, file }) => {
    const whole = `${part}:${look}` as OpeningLook
    return { look: whole, name: NAMES[whole], caption: name, file }
  })
const OF: Record<OpeningPart, readonly Picture<OpeningLook>[]> = { door: looksOf('door'), window: looksOf('window') }
/** The pictures under "New door" and "New window". */
export const picturesOf = (part: OpeningPart): readonly Picture<OpeningLook>[] => OF[part]

const DOORS = OF.door.map((picture) => ({ ...picture, group: 'Doors' }))
const WINDOWS = OF.window.map((picture) => ({ ...picture, group: 'Windows' }))
const BOTH: Record<OpeningPart, readonly Picture<OpeningLook>[]> = { door: [...DOORS, ...WINDOWS], window: [...WINDOWS, ...DOORS] }
/** All of them under "Change this ...", its own sort first (SPEC v57 rule 10). */
export const picturesFor = (part: OpeningPart): readonly Picture<OpeningLook>[] => BOTH[part]
