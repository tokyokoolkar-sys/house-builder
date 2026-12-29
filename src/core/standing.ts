// v13 (SPEC rules 10–12): walls, columns and stairs stand on platforms, and go up and down with them.
import { COLUMN_HEIGHT_MIN, PLATFORM_HEIGHT_MAX, STAIR_CLIMB_MIN } from './constants'
import { arcLength, pointAt } from '../features/walls/arc'
import { floorOutline } from '../features/floors/floorOutline'
import { pointInPolygon } from './geometry'
import { bottomOf, levelHeight, stairClimb, wallBaseMax, wallTop } from './levels'
import { editEach, given, listOf, type Given, type Ids } from './editEach'
import { useHouse } from './store'
import type { Column, FloorShape, HouseDoc, Id, Selection, Stair, Vec2, Wall } from './types'
import { carriersOn, standingOf } from '../features/openings/runs'
import { brokenText, newlyBroken, standingProblems } from '../features/openings/stand'

/** A bottom as stored: a multiple of 0.05, never -0. */
const tidy = (metres: number) => Math.round(metres * 1e6) / 1e6 + 0
/** the steps of "Stands at" */
export const BASE_STEP = 0.05
export const WALL_NEEDS_HEIGHT = 'A wall needs height'
export const NO_COLUMN_ROOM = 'No room for the column under the ceiling'

/** The plan point that decides what an object stands on: a wall's middle, a column's centre, a stair's foot. */
export function footOf(kind: 'wall' | 'column' | 'stair', thing: Wall | Column | Stair): Vec2 {
  if (kind === 'wall') {
    const wall = thing as Wall
    return pointAt(wall, arcLength(wall) / 2)
  }
  return (thing as Column | Stair).at
}

/** Whether a platform's outline holds the point (its edges included, so a wall on the rim still stands on it). */
function holds(floor: FloorShape, p: Vec2): boolean {
  // v19: a curved edge holds by its curve (SPEC v19 rule 6).
  const outline = floorOutline(floor)
  if (pointInPolygon(p, outline)) return true
  return outline.some((a, i) => {
    const b = outline[(i + 1) % outline.length]
    const [dx, dz] = [b.x - a.x, b.z - a.z]
    const length = Math.hypot(dx, dz)
    if (length === 0) return false
    const t = ((p.x - a.x) * dx + (p.z - a.z) * dz) / (length * length)
    if (t < -1e-9 || t > 1 + 1e-9) return false
    return Math.abs((p.x - a.x) * dz - (p.z - a.z) * dx) / length < 1e-6
  })
}

/** The highest platform (a drawn floor above 0) of the level whose outline holds the point; 0 when none does. */
export function standingBase(doc: HouseDoc, levelId: Id, point: Vec2): number {
  let base = 0
  for (const floor of Object.values(doc.floors)) {
    if (floor.levelId !== levelId || floor.height <= 0) continue
    if (floor.height > base && holds(floor, point)) base = floor.height
  }
  return tidy(Math.min(PLATFORM_HEIGHT_MAX, base))
}

/** Sets an object's bottom in place, leaving the field out at 0 (0 is never stored). */
export function putBase(thing: { base?: number }, base: number): void {
  if (base > 0) thing.base = tidy(base)
  else delete thing.base
}

/** The tallest a column standing at `base` may be: its top no higher than its level's wall top. */
export const columnRoom = (doc: HouseDoc, column: Pick<Column, 'levelId'>, base: number): number => tidy(levelHeight(doc, column.levelId) - base)

/**
 * A column moved to `base`: shortened when its top would pass its level's wall top, only for a column on a
 * platform (a column on the floor keeps any height it had). False when it cannot stand there at all.
 */
function liftColumn(doc: HouseDoc, column: Column, base: number, minHeight: number): boolean {
  if (base > 0) {
    const room = columnRoom(doc, column, base)
    if (room < minHeight - 1e-9) return false
    if (column.height > room) column.height = room
  }
  putBase(column, base)
  return true
}

/** v57: the column as "Stands at" would leave it at `base`, for showing it while its arrow is dragged. */
export function columnAt(doc: HouseDoc, column: Column, base: number): Column {
  const moved = { ...column }
  liftColumn(doc, moved, clampBase(base), 0)
  return moved
}

/** The objects of a floor's level standing on it: bottom equal to `from` and foot on its outline. */
export function standingOn(doc: HouseDoc, floor: FloorShape, from: number): Selection[] {
  const on = (kind: 'wall' | 'column' | 'stair', thing: Wall | Column | Stair) =>
    thing.levelId === floor.levelId && Math.abs(bottomOf(thing) - from) < 1e-9 && holds(floor, footOf(kind, thing))
  return [
    ...Object.values(doc.walls).filter((w) => on('wall', w)).map((w): Selection => ({ kind: 'wall', id: w.id })),
    ...Object.values(doc.columns).filter((c) => on('column', c)).map((c): Selection => ({ kind: 'column', id: c.id })),
    ...Object.values(doc.stairs).filter((s) => on('stair', s)).map((s): Selection => ({ kind: 'stair', id: s.id })),
    // v15: a railing rides with a platform it stands on, as a column does (rule 4).
    ...Object.values(doc.railings)
      .filter((r) => r.levelId === floor.levelId && Math.abs((r.base ?? 0) - from) < 1e-9 && r.nodes.every((p) => holds(floor, p)))
      .map((r): Selection => ({ kind: 'railing', id: r.id })),
    // v18: a piece stands on the highest platform under its centre (its base counts from there), so it rides that one.
    ...Object.values(doc.furniture)
      .filter((f) => f.levelId === floor.levelId && holds(floor, f.at) && standingBase(doc, f.levelId, f.at) <= tidy(floor.height) + 1e-9)
      .map((f): Selection => ({ kind: 'furniture', id: f.id })),
  ]
}

/**
 * Inside a commit, after floor `floorId`'s height changed from `from`: the walls, columns and stairs standing on it
 * (bottom equal to `from`, foot on its outline) take its new height as their bottom (SPEC v13 rule 12). A wall whose
 * new bottom would reach its top, or a column with no room left under its level's top, stays where it is.
 */
export function carryStanding(draft: HouseDoc, floorId: Id, from: number): void {
  const floor = draft.floors[floorId]
  if (!floor) return
  // Below the floor nothing stands lower than 0 in v13 (rule 16).
  const to = tidy(Math.min(PLATFORM_HEIGHT_MAX, Math.max(0, floor.height)))
  const was = tidy(Math.max(0, from))
  // Only a platform carries: a flat or sunken floor that rises lifts nothing that stood on the level's floor.
  if (to === was || from <= 0) return
  // Who stood on it is read with its old outline and height; only the height changed.
  for (const { kind, id } of standingOn(draft, floor, was)) {
    if (kind === 'wall') {
      // A wall that would lose its height, or whose doors and windows would stick out of its top, stays.
      if (!baseProblem(draft, 'wall', id, to)) putBase(draft.walls[id], to)
    } else if (kind === 'column') liftColumn(draft, draft.columns[id], to, COLUMN_HEIGHT_MIN)
    else if (kind === 'railing') putBase(draft.railings[id], to)
    // v18: a piece's base counts from the floor under it, so it is lifted with it already.
    else if (kind === 'furniture') continue
    else carryStair(draft, draft.stairs[id], to)
  }
}

/**
 * A stair carried to bottom `to`. One with a climb of its own keeps its top where it was, so it still lands where it
 * did; it stays put when that would leave it less than the shortest climb, or when its top would pass the floor above.
 */
function carryStair(draft: HouseDoc, stair: Stair, to: number): void {
  if (stair.climb === undefined) return putBase(stair, to)
  const top = tidy(bottomOf(stair) + stair.climb)
  const climb = tidy(top - to)
  if (climb < STAIR_CLIMB_MIN - 1e-9 || top > stairClimb(draft, stair.levelId) + 1e-9) return
  putBase(stair, to)
  stair.climb = climb
}

/** What of the wall's own cannot be with its bottom at `base`, as a toast says it, or null. */
function wallBaseProblem(doc: HouseDoc, wall: Wall, base: number): string | null {
  if (base >= wallTop(doc, wall) - 1e-9) return WALL_NEEDS_HEIGHT
  // Its doors and windows go up with it, so they must still fit under its top; v44: one running up through the floor
  // above, and every one running on along it, must still stand (SPEC v44 F7).
  const room = wallTop(doc, wall) - base
  for (const o of Object.values(doc.openings)) {
    const up = o.wallId === wall.id && standingOf(doc, o).carriers.some((c) => c.storey > 0)
    if (o.wallId === wall.id && !up && o.sill + o.height > room + 1e-6) return 'A door or window would stick out of the top'
  }
  return null
}

const stoodAt = (wall: Wall, base: number): Wall => {
  const moved = { ...wall }
  putBase(moved, base)
  return moved
}

/**
 * Why the walls cannot all stand where `baseOf` has them, as a toast says it, or null: of the last where it is that one, for the number
 * is on it (SPEC v57 rule 26). The house is looked over once, after them all, for that takes longest and a drag asks at every step.
 */
export function wallBasesProblem(doc: HouseDoc, walls: readonly Wall[], baseOf: (wall: Wall) => number): string | null {
  const after = { ...doc, walls: { ...doc.walls } }
  for (const wall of walls.toReversed()) {
    const problem = wallBaseProblem(doc, wall, baseOf(wall))
    if (problem) return problem
    after.walls[wall.id] = stoodAt(wall, baseOf(wall))
  }
  const broken = newlyBroken(doc, after)
  return broken ? brokenText(after, broken) : null
}

/**
 * The walls in groups that only go up or down together: one door or window across a joint holds its two walls at one height (SPEC v44
 * rule 3). One of them asked alone would be refused for the other, which is asked for the same.
 */
function goingTogether(doc: HouseDoc, walls: readonly Wall[]): Wall[][] {
  const carriers = carriersOn(doc)
  const red = standingProblems(doc)
  const groups: { walls: Wall[]; over: Set<string> }[] = []
  for (const wall of walls) {
    // Walls of two storeys under one window stand each on their own floor, and one that is red already holds nothing.
    const over = new Set((carriers.get(wall.id) ?? []).flatMap(({ hole, storey }) => (red.has(hole.id) ? [] : [`${hole.id}:${storey}`])))
    const joined = { walls: [wall], over }
    for (const other of groups.filter((one) => [...one.over].some((key) => over.has(key)))) {
      groups.splice(groups.indexOf(other), 1)
      joined.walls.unshift(...other.walls)
      other.over.forEach((key) => over.add(key))
    }
    groups.push(joined)
  }
  return groups.map((one) => one.walls)
}

/** Why each wall that cannot stand where `baseOf` has it cannot, where they cannot all: what has to go together is asked together. */
function wallsHeldBack(doc: HouseDoc, walls: readonly Wall[], baseOf: (wall: Wall) => number): Map<Id, string> {
  const moving = walls.filter((wall) => baseOf(wall) !== bottomOf(wall))
  const refused = new Map<Id, string>()
  if (wallBasesProblem(doc, moving, baseOf) === null) return refused
  for (const wall of moving) {
    const problem = wallBaseProblem(doc, wall, baseOf(wall))
    if (problem) refused.set(wall.id, problem)
  }
  // Each group of the house as those before it left it.
  let now = doc
  for (const group of goingTogether(doc, moving.filter(({ id }) => !refused.has(id)))) {
    const problem = wallBasesProblem(now, group, baseOf)
    if (problem) group.forEach(({ id }) => refused.set(id, problem))
    else now = { ...now, walls: { ...now.walls, ...Object.fromEntries(group.map((wall) => [wall.id, stoodAt(wall, baseOf(wall))])) } }
  }
  // In the order they were asked in, for it is the first one's reason that is given (reasonOf).
  return new Map(moving.flatMap(({ id }): [Id, string][] => (refused.has(id) ? [[id, refused.get(id)!]] : [])))
}

/** Why an object cannot stand at `base`, as a toast says it, or null. */
export function baseProblem(doc: HouseDoc, kind: 'wall' | 'column', id: Id, base: number): string | null {
  if (kind === 'wall') return Object.hasOwn(doc.walls, id) ? wallBasesProblem(doc, [doc.walls[id]], () => base) : null
  const column = doc.columns[id]
  if (column && base > 0 && columnRoom(doc, column, base) < COLUMN_HEIGHT_MIN - 1e-9) return NO_COLUMN_ROOM
  return null
}

/**
 * A bottom as the card takes it: 0..max m, in 0.05 steps. Columns keep PLATFORM_HEIGHT_MAX (1.2); v24 (SPEC H1): a wall
 * passes wallBaseMax, its level's height less 0.3, so it can hang.
 */
export const clampBase = (base: number, max: number = PLATFORM_HEIGHT_MAX): number =>
  tidy(Math.min(max, Math.max(0, Math.round(base / BASE_STEP) * BASE_STEP)))

/**
 * "Stands at" (SPEC v13 rule 10): one commit, clamped 0..1.2 in 0.05 steps (a wall: to wallBaseMax, v24 H1); none when it is already there.
 * Refused, with a toast, for a wall whose bottom would reach its top. A column on a platform is shortened to fit
 * under its level's top. False when nothing changed.
 */
export function setBase(kind: 'wall' | 'column', ids: Ids, base: Given<number>): boolean {
  const next = (own: Wall | Column, max: number) => clampBase(given(base, bottomOf(own)), max)
  if (kind === 'column')
    return (
      editEach('Stands at', 'column', ids, (own, doc) => {
        const to = next(own, PLATFORM_HEIGHT_MAX)
        if (to === bottomOf(own)) return own
        const problem = baseProblem(doc, 'column', own.id, to)
        if (problem) return problem
        const moved = { ...own }
        liftColumn(doc, moved, to, 0)
        return moved
      }).length > 0
    )
  const { doc: was } = useHouse.getState()
  const all = listOf(ids).flatMap((id) => (Object.hasOwn(was.walls, id) ? [was.walls[id]] : []))
  const to = (own: Wall) => next(own, wallBaseMax(was, own))
  const refused = wallsHeldBack(was, all, to)
  return editEach('Stands at', 'wall', ids, (own) => refused.get(own.id) ?? (to(own) === bottomOf(own) ? own : stoodAt(own, to(own)))).length > 0
}

/**
 * Moving a lone platform (SPEC v13 rule 12): the selection with what stands on it added, so they move as one.
 * Anything else comes back as it is.
 */
export function withRiders(doc: HouseDoc, selected: readonly Selection[]): readonly Selection[] {
  if (selected.length !== 1 || selected[0].kind !== 'floor') return selected
  const floor = doc.floors[selected[0].id]
  if (!floor || floor.height <= 0) return selected
  return [...selected, ...standingOn(doc, floor, tidy(floor.height))]
}
