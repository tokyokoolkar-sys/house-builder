// v55 (SPEC v55 rule 44): where a list or picker of the bar opens, in pixels of the window: where it hides least of the thing whose
// colour or handrail one is choosing. Pure; Popover asks it as a panel opens.
import type { ScreenRect } from './barPlace'

export interface ScreenPoint {
  x: number
  y: number
}

export interface PanelPlaceInput {
  button: ScreenRect
  bar: ScreenRect
  /** as large as it would like to be */
  panel: { width: number; height: number }
  /** what the top bar, the storeys, More, the row of tools and the open strip leave of the window */
  free: ScreenRect
  /** the outermost points of the thing and its arrows; none when it is drawn by nothing */
  thing: readonly ScreenPoint[]
}

export interface PanelPlace {
  left: number
  top: number
  bottom: number
  /** it hangs by its lower edge, and grows upwards from there */
  up: boolean
}

/** between a panel and the bar, and round it to everything else */
export const GAP = 8
/** A higher panel may scroll in this much room, and takes no place with less. */
export const FAIR_ROOM = 260
/** where no place is free of the other panels it is still this high */
const LEAST = 160

const cross = (o: ScreenPoint, a: ScreenPoint, b: ScreenPoint) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)

/** The outline round the points, all one way about. */
function hull(points: readonly ScreenPoint[]): ScreenPoint[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  const half = (along: readonly ScreenPoint[]) => {
    const line: ScreenPoint[] = []
    for (const point of along) {
      while (line.length > 1 && cross(line[line.length - 2], line[line.length - 1], point) <= 0) line.pop()
      line.push(point)
    }
    return line.slice(0, -1)
  }
  return [...half(sorted), ...half(sorted.toReversed())]
}

/** What of the outline lies on one side of an upright or level line: `past` is how far a point is on that side. */
function cut(outline: readonly ScreenPoint[], past: (point: ScreenPoint) => number): ScreenPoint[] {
  return outline.flatMap((to, i) => {
    const from = outline.at(i - 1)!
    const [a, b] = [past(from), past(to)]
    const crossing = a >= 0 === b >= 0 ? [] : [{ x: from.x + ((to.x - from.x) * a) / (a - b), y: from.y + ((to.y - from.y) * a) / (a - b) }]
    return b >= 0 ? [...crossing, to] : crossing
  })
}

/** How much of the outline round these points the rectangle covers, in square pixels. */
export function covered(thing: readonly ScreenPoint[], { left, top, right, bottom }: ScreenRect): number {
  let rest = hull(thing)
  for (const past of [(p: ScreenPoint) => p.x - left, (p: ScreenPoint) => right - p.x, (p: ScreenPoint) => p.y - top, (p: ScreenPoint) => bottom - p.y]) rest = cut(rest, past)
  return Math.abs(rest.reduce((sum, p, i) => sum + rest.at(i - 1)!.x * p.y - p.x * rest.at(i - 1)!.y, 0)) / 2
}

/** The way between two rectangles; 0 when they touch. */
const between = (a: ScreenRect, b: ScreenRect) => Math.hypot(Math.max(0, a.left - b.right, b.left - a.right), Math.max(0, a.top - b.bottom, b.top - a.bottom))

/** what the texture panel keeps between it and the picker, and to the window's edge (catalog/texture.css) */
const BESIDE_GAP = 12
const EDGE = 16

export interface BesideInput {
  picker: { left: number; right: number }
  /** the right end of the storeys or of More, and the window's */
  from: number
  to: number
  /** as wide as it would like to be, and where it stands from top to bottom */
  panel: { width: number; top: number; bottom: number }
  thing: readonly ScreenPoint[]
}

/**
 * Which side of the picker the texture panel takes: the one with more room; with all it wants on both, the one where it covers
 * less of the thing, and the right one when that is the same.
 */
export function besidePlace({ picker, from, to, panel: { width: wanted, top, bottom }, thing }: BesideInput): { left: number; width: number } {
  const [before, after] = [picker.left - from, to - picker.right].map((room) => Math.min(wanted, room - BESIDE_GAP - EDGE))
  const [leftSide, rightSide] = [
    { left: picker.left - BESIDE_GAP - before, width: before },
    { left: picker.right + BESIDE_GAP, width: after },
  ]
  if (before !== after) return before > after ? leftSide : rightSide
  const covers = ({ left, width }: typeof leftSide) => covered(thing, { left, right: left + width, top, bottom })
  return covers(leftSide) < covers(rightSide) ? leftSide : rightSide
}

/**
 * Over the bar or under it, or past one of its ends, level with its top or its bottom edge: the place that covers least of the
 * thing, and of those that cover equally little the one nearest the button. Places on another panel or out of the window do not
 * count; where there is no other, over or under it, whichever has more room.
 */
export function panelPlace({ button, bar, panel: { width, height }, free, thing }: PanelPlaceInput): PanelPlace {
  const [low, high] = [free.left + GAP, free.right - GAP - width]
  const over = { up: true, edge: bar.top - GAP }
  const under = { up: false, edge: bar.bottom + GAP }
  const roomOf = ({ up, edge }: { up: boolean; edge: number }) => (up ? edge - free.top - GAP : free.bottom - GAP - edge)
  const placed = (left: number, { up, edge }: { up: boolean; edge: number }, room: number): PanelPlace => {
    const tall = Math.min(height, room)
    return { left, top: up ? edge - tall : edge, bottom: up ? edge : edge + tall, up }
  }
  const inside = (left: number) => Math.max(low, Math.min(left, high))
  // At its button's one side or its other; or as far along the bar as it takes to stand clear of the thing.
  const atButton = [button.left, button.right - width].map(inside)
  const alongside = (side: typeof over) => {
    const { top, bottom } = placed(0, side, roomOf(side))
    const xs = cut(cut(hull(thing), (p) => p.y - top), (p) => bottom - p.y).map(({ x }) => x)
    const clear = [Math.min(...xs) - GAP - width, Math.max(...xs) + GAP].map(inside).filter((left) => left < bar.right && left + width > bar.left)
    return xs.length > 0 ? [...atButton, ...clear] : atButton
  }
  const ends = [bar.right + GAP, bar.left - GAP - width]
  const places = [
    ...[over, under].flatMap((side) => alongside(side).map((left) => ({ left, side }))),
    ...ends.flatMap((left) => [{ up: false, edge: bar.top }, { up: true, edge: bar.bottom }].map((side) => ({ left, side }))),
  ]
    .filter(({ left, side }) => left >= low && left <= high && roomOf(side) >= Math.min(height, FAIR_ROOM))
    .map(({ left, side }) => {
      const place = placed(left, side, roomOf(side))
      const rect = { ...place, right: left + width }
      // In hundredths of the panel: a sliver more or less does not send it to the far end of the bar.
      return { place, covers: Math.round((covered(thing, rect) / (width * (rect.bottom - rect.top))) * 100), far: between(rect, button) }
    })
    .sort((a, b) => a.covers - b.covers || a.far - b.far)
  if (places.length > 0) return places[0].place
  const side = roomOf(over) >= FAIR_ROOM || roomOf(over) >= roomOf(under) ? over : under
  return placed(atButton[0], side, Math.max(LEAST, roomOf(side)))
}
