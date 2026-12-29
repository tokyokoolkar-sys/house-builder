// v56 (SPEC v56 rules 8 to 10): the floors the build grid lies on, each as it is drawn now (a drag's shape among them), and
// the grid's lines cut to them. The floors tell of themselves (useGridFloor); the grid (Grid.tsx) reads those of the storey in view.
import { useEffect, useSyncExternalStore } from 'react'
import { Color } from 'three'
import { GRID_Y } from '../core/constants'
import { resolveColor } from '../core/finishes'
import type { FloorFinish, Id, Vec2 } from '../core/types'
import { gridLines } from './gridLines'

export interface GridFloor {
  levelId: Id
  /** what is drawn of it on the plan */
  outline: readonly Vec2[]
  /** where another floor is drawn instead; a stair's hole or an opening does not count: there the grid runs on over it */
  holes?: readonly (readonly Vec2[])[]
  /** its top, metres over its level's floor */
  top: number
  finish: FloorFinish
}

const floors = new Map<string, GridFloor>()
const listeners = new Set<() => void>()
/** each level's floors, the same array until one of them changes */
const byLevel = new Map<Id, readonly GridFloor[]>()

function put(key: string, floor: GridFloor | null): void {
  const before = floors.get(key)
  if (!before && !floor) return
  if (floor) floors.set(key, floor)
  else floors.delete(key)
  for (const one of [before, floor]) if (one) byLevel.delete(one.levelId)
  for (const listener of listeners) listener()
}

/** Tells the grid of a floor as it is drawn, by a name of its own; null while it is not. */
export function useGridFloor(key: string, floor: GridFloor | null): void {
  // By value: a commit makes many outlines anew that are as they were (rule 10).
  const text = floor && JSON.stringify(floor)
  useEffect(() => put(key, text ? (JSON.parse(text) as GridFloor) : null), [key, text])
  useEffect(() => () => put(key, null), [key])
}

export function gridFloorsOf(levelId: Id): readonly GridFloor[] {
  let found = byLevel.get(levelId)
  if (!found) byLevel.set(levelId, (found = [...floors.values()].filter((floor) => floor.levelId === levelId)))
  return found
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const useGridFloors = (levelId: Id): readonly GridFloor[] => useSyncExternalStore(subscribe, () => gridFloorsOf(levelId))

/** What the lines are drawn in: light ones, dark ones on a light floor, and light ones drawn after a floor that is seen through. */
export type GridTone = 'light' | 'dark' | 'clear'
/** a floor lighter than this (linear luminance) takes dark lines while the day lights it: by day a light and a dark one stand out alike there */
const LIGHT_FLOOR = 0.36

export function gridTone({ kind, color }: FloorFinish): GridTone {
  // Glass, and a pool, whose water lies over the lines on its bottom.
  if (kind === 'glass' || kind === 'water') return 'clear'
  const { r, g, b } = new Color(resolveColor(color))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > LIGHT_FLOOR ? 'dark' : 'light'
}

/** the sun's height, degrees, under which light lines read on a light floor too and dark ones no more; under cloud the day keeps longer */
const DUSK = 12
const DUSK_CLOUD = 4

/** v56 (SPEC v56 rule 9): whether it is too dark for dark lines. It hangs on the sun's height alone, so that as Time is dragged they change once. */
export const tooDark = ({ elevation, overcast }: { elevation: number; overcast: boolean }): boolean => elevation < (overcast ? DUSK_CLOUD : DUSK)

type Span = readonly [from: number, to: number]
/** a line this near a floor's edge lies on the floor, whichever side of it the edge is */
const EDGE = 1e-3

/** Where a line at `at` across one axis is inside a ring, along the other. */
function crossings(ring: readonly Vec2[], across: 'x' | 'z', at: number): Span[] {
  const along = across === 'x' ? 'z' : 'x'
  const met: number[] = []
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    if (a[across] > at !== b[across] > at) met.push(a[along] + ((at - a[across]) / (b[across] - a[across])) * (b[along] - a[along]))
  })
  met.sort((p, q) => p - q)
  return met.flatMap((from, i): Span[] => (i % 2 === 0 && i + 1 < met.length ? [[from, met[i + 1]]] : []))
}

const common = (spans: readonly Span[], [from, to]: Span): Span[] =>
  spans.flatMap(([a, b]): Span[] => (Math.min(b, to) - Math.max(a, from) > EDGE ? [[Math.max(a, from), Math.min(b, to)]] : []))
const without = (spans: readonly Span[], [from, to]: Span): Span[] =>
  spans.flatMap(([a, b]) => ([[a, Math.min(b, from)], [Math.max(a, to), b]] as Span[]).filter(([p, q]) => q - p > EDGE))

/** The stretches of a line that lie on a floor. */
function onFloor({ outline, holes = [] }: GridFloor, across: 'x' | 'z', at: number): Span[] {
  const beside = (p: number) => holes.reduce((left, hole) => crossings(hole, across, p).reduce(without, left), crossings(outline, across, p))
  const first = beside(at - EDGE)
  return [...first, ...first.reduce(without, beside(at + EDGE))]
}

export interface GridSize {
  /** half the lot, each way */
  hx: number
  hz: number
  step: number
  /** lines this far apart are drawn already */
  skip?: number
}

/**
 * The grid's lines, two points each: on every floor a little over its top, the highest first where they lie over one another,
 * and everywhere else across the lot at the storey's height.
 */
export function gridOnFloors(all: readonly GridFloor[], { hx, hz, step, skip }: GridSize): Record<GridTone, number[]> {
  const lines: Record<GridTone, number[]> = { light: [], dark: [], clear: [] }
  const highest = [...all].sort((a, b) => b.top - a.top).map((floor) => ({ floor, tone: gridTone(floor.finish), box: boxOf(floor.outline) }))
  const lay = (across: 'x' | 'z', half: number, other: number) => {
    const draw = (tone: GridTone, at: number, y: number, [from, to]: Span) =>
      void (across === 'x' ? lines[tone].push(at, y, from, at, y, to) : lines[tone].push(from, y, at, to, y, at))
    for (const at of gridLines(half, step, skip)) {
      let free: Span[] = [[-other, other]]
      for (const { floor, tone, box } of highest) {
        if (at < box[across][0] - EDGE || at > box[across][1] + EDGE) continue
        for (const span of onFloor(floor, across, at)) {
          for (const shown of common(free, span)) draw(tone, at, floor.top + GRID_Y, shown)
          free = without(free, span)
        }
      }
      for (const span of free) draw('light', at, GRID_Y, span)
    }
  }
  lay('x', hx, hz)
  lay('z', hz, hx)
  return lines
}

function boxOf(ring: readonly Vec2[]): Record<'x' | 'z', Span> {
  const [xs, zs] = [ring.map((p) => p.x), ring.map((p) => p.z)]
  return { x: [Math.min(...xs), Math.max(...xs)], z: [Math.min(...zs), Math.max(...zs)] }
}
