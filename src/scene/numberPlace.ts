// v57 (SPEC v57 rule 15): where the numbers of the handles stand on screen, in pixels. Pure; NumberTracker asks it every frame.
import type { ScreenRect } from '../features/bar/barPlace'

export interface ScreenAt {
  x: number
  y: number
}

/** A handle: its middle, and how far from it it is drawn and caught. */
export interface HandleSpot extends ScreenAt {
  reach: number
}

export interface NumberSpot {
  handle: HandleSpot
  /** a unit step on screen, the way off its thing */
  out: ScreenAt
  size: { width: number; height: number }
  /** how far from the eye the handle is */
  far: number
  /** its handle or itself is pointed at, or it is typed in */
  pointed: boolean
  held: boolean
  /** it only shows while pointed at */
  quiet: boolean
  /** which way it stood in the frame before (Placed.turn); null when it was not shown */
  last: number | null
}

export interface Placed extends ScreenAt {
  /** which of the ways round its handle it stands: 0 is straight out */
  turn: number
}

/** between a number and its handle, and every other */
const GAP = 4
/** between a number and the bar, and the page's panels */
const CLEAR = 8
/** at the edge of the view */
const EDGE = 8
/** how much room a place must have to spare before a number goes there or comes back: so none is taken and left again by a camera that trembles */
export const STAY = 10
/** The nearer of two that overlap has its place; one that is shown keeps it until the other is nearer by this share, the firmer the less it had to turn: two as near as each other do not take turns. */
const NEARER = 0.95
/** straight out, and where that is not free a little, a quarter and then more to either side: an arrow up under the top bar has its number below its tip */
const TURNS = [0, 45, -45, 90, -90, 135, -135].map((degrees) => (degrees * Math.PI) / 180)

const grown = ({ left, top, right, bottom }: ScreenRect, by: number): ScreenRect => ({ left: left - by, top: top - by, right: right + by, bottom: bottom + by })
const overlap = (a: ScreenRect, b: ScreenRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

function onHandle({ left, top, right, bottom }: ScreenRect, { x, y, reach }: HandleSpot): boolean {
  return Math.hypot(x - Math.max(left, Math.min(x, right)), y - Math.max(top, Math.min(y, bottom))) < reach
}

/** The label a turn from straight out, just clear of its handle: it goes round it without a step as the way out turns. */
function rectAt({ handle, out, size: { width, height } }: Pick<NumberSpot, 'handle' | 'out' | 'size'>, turn: number): ScreenRect {
  const [cos, sin] = [Math.cos(TURNS[turn]), Math.sin(TURNS[turn])]
  const [x, y] = [out.x * cos - out.y * sin, out.x * sin + out.y * cos]
  const reach = handle.reach + GAP
  const far = Math.min((reach + width / 2) / Math.max(Math.abs(x), 1e-6), (reach + height / 2) / Math.max(Math.abs(y), 1e-6))
  const left = handle.x + x * far - width / 2
  const top = handle.y + y * far - height / 2
  return { left, top, right: left + width, bottom: top + height }
}

/** Where a number stands with nothing in its way: what the bar keeps clear of, so that the bar never waits for the numbers. */
export const straightOut = (spot: Pick<NumberSpot, 'handle' | 'out' | 'size'>): ScreenRect => rectAt(spot, 0)

const inView = ({ left, top, right, bottom }: ScreenRect, view: ScreenRect) => left >= view.left + EDGE && top >= view.top + EDGE && right <= view.right - EDGE && bottom <= view.bottom - EDGE

/** One that has to be seen whatever is in its way, moved into the view. */
function forced(spot: NumberSpot, view: ScreenRect): Placed {
  const { left, top, right, bottom } = rectAt(spot, 0)
  return {
    x: Math.round(Math.max(view.left + EDGE, Math.min(left, view.right - EDGE - (right - left)))),
    y: Math.round(Math.max(view.top + EDGE, Math.min(top, view.bottom - EDGE - (bottom - top)))),
    turn: 0,
  }
}

/**
 * The place of each number, null for one left out. Straight out of its handle, else round it where it is clear of every other handle,
 * of `blocks` (the bar, the strip, the panels) and of the numbers nearer to the eye. One that has no such side is left out until it is pointed at; while
 * a handle is held only its own shows.
 */
export function placeNumbers(spots: readonly NumberSpot[], handles: readonly HandleSpot[], blocks: readonly ScreenRect[], view: ScreenRect): (Placed | null)[] {
  const placed: (Placed | null)[] = spots.map(() => null)
  const held = spots.findIndex((spot) => spot.held)
  const taken: ScreenRect[] = []

  const place = (spot: NumberSpot): Placed | null => {
    for (let turn = 0; turn < TURNS.length; turn++) {
      const rect = rectAt(spot, turn)
      // Where it stands it stays while there is room; anywhere better, and coming back, only with room to spare.
      const spare = spot.last === null || turn < spot.last ? STAY : 0
      const free =
        inView(grown(rect, spare), view) &&
        !blocks.some((block) => overlap(grown(rect, CLEAR + spare), block)) &&
        !handles.some((other) => (other.x !== spot.handle.x || other.y !== spot.handle.y) && onHandle(grown(rect, spare), other))
      if (!free || taken.some((other) => overlap(grown(rect, GAP + spare), other))) continue
      return { x: Math.round(rect.left), y: Math.round(rect.top), turn }
    }
    return null
  }

  if (held >= 0) {
    placed[held] = place(spots[held]) ?? forced(spots[held], view)
    return placed
  }
  const weight = ({ far, last }: NumberSpot) => far * (last === null ? 1 : NEARER ** (1 / (last + 1)))
  const order = spots.map((_, i) => i).filter((i) => spots[i].pointed || !spots[i].quiet)
  order.sort((a, b) => Number(spots[b].pointed) - Number(spots[a].pointed) || weight(spots[a]) - weight(spots[b]))
  for (const i of order) {
    const spot = spots[i]
    const at = place(spot) ?? (spot.pointed ? forced(spot, view) : null)
    if (!at) continue
    placed[i] = at
    taken.push({ left: at.x, top: at.y, right: at.x + spot.size.width, bottom: at.y + spot.size.height })
  }
  return placed
}
