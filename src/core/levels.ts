// Storeys: where each level stands, which one the tools work on, and the changes to the list of levels.
import { useShallow } from 'zustand/react/shallow'
import {
  GROUND_LEVEL_ID,
  HANG_HEIGHT,
  LEVEL_GAP_MIN,
  LEVEL_HEIGHT_MAX,
  LEVEL_HEIGHT_MIN,
  LEVEL_HEIGHT_STEP,
  LOW_WALL_MIN,
  MAX_LEVELS,
  SLAB_THICKNESS,
  WALL_HEIGHT,
} from './constants'
import { dropMissingMembers } from '../features/repeat/members'
import { liesAlong } from '../features/walls/arc'
import { carryParapets, roofTopOnLevel } from './parapets'
import { carryRims } from './slabPaint'
import { useHouse } from './store'
import type { HouseDoc, Id, Level, Stair, Wall } from './types'
import { isPublishedList } from './untouched'
import { useUI } from './ui'
import { brokenText, keepOpenings, newlyBroken, newlyThrough, reachesText } from '../features/openings/stand'

/** Where a level is drawn relative to the active one: above is hidden, below is shown but inert. */
export type LevelRelation = 'below' | 'active' | 'above'

/** Rounds away float drift, so 3 + 2.7 + 0.1 steps stay exact enough to compare. */
const tidy = (metres: number) => Math.round(metres * 1e6) / 1e6

export const levelIndex = (doc: HouseDoc, id: Id): number => doc.levels.findIndex((level) => level.id === id)

/** The level, or the ground when the id is not (or no longer) one of the doc's. */
export function levelOf(doc: HouseDoc, id: Id): Level {
  return doc.levels[levelIndex(doc, id)] ?? doc.levels[0]
}

/**
 * Metres from the lot to this level's floor: the wall height of every level below plus the slab that
 * rests on each one's wall tops (v6), added up. The slab fills [base - SLAB_THICKNESS, base].
 * v13: a level with a `base` of its own starts there, and the stacked levels above it count from it.
 */
export function levelBase({ levels }: Pick<HouseDoc, 'levels'>, id: Id): number {
  const index = Math.max(0, levels.findIndex((level) => level.id === id))
  const known = stacks.get(levels)
  if (known) return known.bases[index]
  if (!isPublishedList(levels)) return baseAt(levels, index)
  const bases = levels.map((_, i) => baseAt(levels, i))
  stacks.set(levels, { bases, top: Math.max(...levels.map(({ height }, i) => tidy(bases[i] + height))) })
  return bases[index]
}

/** v56: the storeys of a published house, added up once: every wall, window and slab asks for them, thousands of times a change. */
const stacks = new WeakMap<readonly Level[], { bases: readonly number[]; top: number }>()

function baseAt(levels: readonly Level[], index: number): number {
  // The same additions in the same order as before v13, so a stacked house keeps its exact numbers.
  let sum = 0
  for (let i = 1; i <= index; i++) {
    const own = levels[i].base
    sum = own ?? sum + levels[i - 1].height + SLAB_THICKNESS
  }
  return tidy(sum)
}

/** v13: the level right below or above by base (the list is kept in base order), or null. */
export const levelBelow = (doc: HouseDoc, id: Id): Level | null => doc.levels[levelIndex(doc, id) - 1] ?? null
export const levelAbove = (doc: HouseDoc, id: Id): Level | null => {
  const index = levelIndex(doc, id)
  return index < 0 ? null : (doc.levels[index + 1] ?? null)
}

/** v13: where an object stands above its level's floor (a wall, column or stair on a platform); 0 = on the floor. */
export const bottomOf = (thing: { base?: number }): number => thing.base ?? 0

export const levelHeight = (doc: HouseDoc, id: Id): number => levelOf(doc, id).height

/**
 * v24 (SPEC H1): the highest a wall's bottom may stand above its level's floor: the level's height less LOW_WALL_MIN, so a
 * wall always leaves a band of its own under it. A wall on no known level is held to the ground's.
 */
export function wallBaseMax(doc: Pick<HouseDoc, 'levels'>, wall: Pick<Wall, 'levelId'>): number {
  const level = doc.levels.find((one) => one.id === wall.levelId) ?? doc.levels[0]
  return tidy(level.height - LOW_WALL_MIN)
}

/**
 * v24 (SPEC H3): true when the wall's bottom stands HANG_HEIGHT or more over this level's floor, so the walker passes under
 * it and it bounds no room there (a bottom at exactly HANG_HEIGHT hangs, as the walker's own test is strict). No wall saved
 * before v24 hangs over its own level: their bottoms are at most 1.2.
 */
export function hangsOver(doc: Pick<HouseDoc, 'levels'>, wall: Pick<Wall, 'levelId' | 'base'>, levelId: Id): boolean {
  return tidy(levelBase(doc, wall.levelId) + bottomOf(wall) - levelBase(doc, levelId)) >= HANG_HEIGHT - 1e-9
}

/** Metres from the lot to this level's wall tops: where the slab of the level above starts. */
export const levelTop = (doc: HouseDoc, id: Id): number => tidy(levelBase(doc, id) + levelHeight(doc, id))

/** v13: by base, a level lower than the active one is below it, a higher one above (an unknown id counts as the ground). */
export function levelRelation(doc: HouseDoc, id: Id, activeId: Id): LevelRelation {
  const own = levelOf(doc, id).id
  const active = levelOf(doc, activeId).id
  if (own === active) return 'active'
  return levelBase(doc, own) < levelBase(doc, active) ? 'below' : 'above'
}

/**
 * True when another level stands on this one, so its slab rests on this level's wall tops. v13: a level that
 * starts lower (a split level beside this one) is not on it; its slab does not cover this level's rooms.
 */
export function hasLevelAbove(doc: HouseDoc, id: Id): boolean {
  const index = levelIndex(doc, id)
  if (index < 0 || index >= doc.levels.length - 1) return false
  const above = doc.levels[index + 1]
  return above.base === undefined || above.base >= levelTop(doc, id) + SLAB_THICKNESS - 1e-9
}

/** How many walls, floors, roofs, columns, railings, stairs, voids, shapes and pieces of furniture stand on this level. */
export function levelContents(doc: HouseDoc, id: Id): number {
  const on = (items: Record<Id, { levelId: Id }>) => Object.values(items).filter((item) => item.levelId === id).length
  return on(doc.walls) + on(doc.floors) + on(doc.roofs) + on(doc.columns) + on(doc.railings) + on(doc.stairs) + on(doc.voids) + on(doc.shapes) + on(doc.furniture)
}

// Tall walls (v5). A wall stands on its own level and may rise through the levels above.

/** Metres from the lot to the top of the highest level. */
/** The highest level top; v13: with levels at heights of their own, a lower level can reach higher. */
export const stackTop = (doc: HouseDoc): number => stacks.get(doc.levels)?.top ?? Math.max(...doc.levels.map((level) => levelTop(doc, level.id)))

/**
 * Metres from the wall's own level's floor to its top. Its level's wall height, unless it is tall:
 * `heightTo` a level above reaches that level's top; `height` is taken as given. Either way never
 * lower than its level's wall height nor above the top of the stack. A `heightTo` that is not a
 * level above the wall's own (deleted, or below) counts as not set.
 * v17: a low wall stops at its own top, `low`, below its level's (SPEC v17 rule 8); it is never tall.
 */
export function wallTop(doc: HouseDoc, wall: Wall): number {
  const own = levelHeight(doc, wall.levelId)
  if (wall.low !== undefined) return tidy(Math.min(own, Math.max(LOW_WALL_MIN, wall.low)))
  const base = levelBase(doc, wall.levelId)
  let top = own
  if (wall.heightTo !== undefined) {
    const to = levelIndex(doc, wall.heightTo)
    if (to > levelIndex(doc, wall.levelId)) top = levelTop(doc, wall.heightTo) - base
  } else if (wall.height !== undefined) {
    top = wall.height
  }
  return tidy(Math.min(stackTop(doc) - base, Math.max(own, top)))
}

/**
 * True when the wall rises into this level from a level below: the level is above the wall's own
 * and the wall's top is higher than the level's floor. Its own level is not "risen into".
 */
export function wallRisesInto(doc: HouseDoc, wall: Wall, levelId: Id): boolean {
  if (levelIndex(doc, levelId) <= levelIndex(doc, wall.levelId)) return false
  // v13: only a tall wall rises into a level above. A wall of its own level's height never reaches a stacked level, but
  // it can pass the floor of a level that starts lower (a split level) without belonging to it.
  if (wall.heightTo === undefined && wall.height === undefined) return false
  return levelBase(doc, wall.levelId) + wallTop(doc, wall) > levelBase(doc, levelId) + 1e-9
}

/**
 * v49: a lower roof's taller walls: those of the level standing on this one (hasLevelAbove; a split level starting
 * lower does not) that are not among this level's own (a tall wall of this level rising into it is this level's). Read
 * by the roof edge rules (pitchedFaces.ts, which adds the own ones that rise past the roof, v51; raisedRuns) and the free
 * edges (roofEdgeLines).
 */
export function wallsAbove(doc: HouseDoc, levelId: Id): Wall[] {
  const above = hasLevelAbove(doc, levelId) ? levelAbove(doc, levelId) : null
  if (!above) return []
  const own = wallsOnLevel(doc, levelId)
  return wallsOnLevel(doc, above.id).filter((wall) => !own.includes(wall))
}

/** The walls that stand on this level or rise into it: what closes its rooms. `among`: of these of its walls alone. */
export function wallsOnLevel(doc: HouseDoc, levelId: Id, among: readonly Wall[] = Object.values(doc.walls)): Wall[] {
  return among.filter((wall) => wall.levelId === levelId || wallRisesInto(doc, wall, levelId))
}

/**
 * The tall-wall fields to keep once the level `deletedId` is gone from `doc` (the doc after the delete):
 * a wall that reached the deleted level's top now reaches the level below it, when that is still above
 * the wall's own; a height in metres is clamped to the new stack. Neither, when nothing tall is left.
 */
function tallAfterDelete(
  before: HouseDoc,
  after: HouseDoc,
  wall: Wall,
  deletedId: Id,
): Pick<Wall, 'height' | 'heightTo'> {
  let { heightTo } = wall
  if (heightTo === deletedId) heightTo = before.levels[levelIndex(before, deletedId) - 1].id
  const reach = { ...wall, heightTo, height: heightTo === undefined ? wall.height : undefined }
  const top = wallTop(after, reach)
  if (top <= levelHeight(after, wall.levelId) + 1e-9) return {}
  return heightTo !== undefined && levelIndex(after, heightTo) > levelIndex(after, wall.levelId) ? { heightTo } : { height: top }
}

/**
 * Why a level change cannot stand, or null: a tall wall now rising into a level where a wall already
 * stands on the same line (walls never merge across levels). Walls that only cross it are left as they are.
 */
function tallOverlap(before: HouseDoc, after: HouseDoc): string | null {
  for (const wall of Object.values(after.walls)) {
    if (wall.height === undefined && wall.heightTo === undefined) continue
    const old = before.walls[wall.id]
    for (const { id } of after.levels) {
      if (!wallRisesInto(after, wall, id) || (old && wallRisesInto(before, old, id))) continue
      const there = Object.values(after.walls).filter((other) => other.levelId === id)
      if (liesAlong(wall, there)) return `A tall wall would rise into a wall on ${levelName(after, id)}; delete one first`
    }
  }
  return null
}

/** The highest opening top (sill + height) on this level's walls, or 0 when it has none. */
export function tallestOpeningTop(doc: HouseDoc, id: Id): number {
  let top = 0
  for (const opening of Object.values(doc.openings)) {
    const wall = doc.walls[opening.wallId]
    // v13: a raised wall's openings are measured from its bottom.
    if (wall?.levelId === id) top = Math.max(top, tidy(bottomOf(wall) + opening.sill + opening.height))
  }
  return top
}

/** v57 (SPEC v57 rule 31): what a person calls the storeys, by their place from the ground up. */
export const storeyName = (index: number): string => (index <= 0 ? 'Ground' : index === 1 ? 'Upstairs' : `Storey ${index + 1}`)

export const levelName = (doc: HouseDoc, id: Id): string => storeyName(levelIndex(doc, id))

/**
 * The metres a stair on this level climbs, from its level's floor to the floor of the level above:
 * the wall height plus the slab on top of it (v6). Every stair reads it here, so the stairs and their
 * slab holes always agree.
 */
export function stairClimb(doc: HouseDoc, id: Id): number {
  // v13: up to the next level's floor when that level starts at a height of its own.
  const above = levelAbove(doc, id)
  if (above?.base !== undefined) return tidy(above.base - levelBase(doc, id))
  return tidy(levelHeight(doc, id) + SLAB_THICKNESS)
}

/** v13: how high this stair rises from its own bottom: its `climb`, else to the next level's floor. */
export const stairRise = (doc: HouseDoc, stair: Stair): number => stair.climb ?? tidy(stairClimb(doc, stair.levelId) - bottomOf(stair))

// The active level.

export interface ActiveLevel {
  id: Id
  index: number
  base: number
  height: number
  /** what a stair on it climbs (stairClimb) */
  climb: number
}

export function activeLevel(doc: HouseDoc, activeId: Id): ActiveLevel {
  const { id, height } = levelOf(doc, activeId)
  return { id, index: levelIndex(doc, id), base: levelBase(doc, id), height, climb: stairClimb(doc, id) }
}

/** The level the tools work on, re-rendering the caller when it or its place in the stack changes. */
export function useActiveLevel(): ActiveLevel {
  const id = useUI((s) => s.activeLevelId)
  return useHouse(useShallow((s) => activeLevel(s.doc, id)))
}

/** Where one level stands right now, and how it relates to the active level. */
export interface LevelPlace {
  base: number
  height: number
  /** what a stair on it climbs (stairClimb) */
  climb: number
  relation: LevelRelation
}

/**
 * For layers drawing a level's objects: draw at `base`; skip 'above'; under 'below',
 * draw but take no pointer events and show no highlights or handles.
 */
export function useLevelPlace(levelId: Id): LevelPlace {
  const activeId = useUI((s) => s.activeLevelId)
  return useHouse(
    useShallow((s) => ({
      base: levelBase(s.doc, levelId),
      height: levelHeight(s.doc, levelId),
      climb: stairClimb(s.doc, levelId),
      relation: levelRelation(s.doc, levelId, activeId),
    })),
  )
}

/** The active level now, for event handlers and commits. */
export const currentLevel = (): ActiveLevel => activeLevel(useHouse.getState().doc, useUI.getState().activeLevelId)

// Changes to the stack. Each is one commit, so one undo step.

/**
 * The new level goes on top and becomes active. False (and a toast) when there are already MAX_LEVELS.
 * Never refused for openings: the new slab sits on the wall tops, so no opening ends up under it.
 */
export function addLevel(): boolean {
  const { doc, commit } = useHouse.getState()
  if (doc.levels.length >= MAX_LEVELS) {
    useUI.getState().toast(`A house has at most ${MAX_LEVELS} storeys`)
    return false
  }
  const id = crypto.randomUUID()
  // v13: stacked on the highest base it is the highest level, but under a taller level below that one it would
  // start inside it (rule 6); then it starts just over that level instead.
  const levels = [...doc.levels, { id, height: WALL_HEIGHT }]
  const range = misplaced({ levels }).has(id) ? levelBaseRange({ ...doc, levels }, id) : null
  const level: Level = range ? { id, height: WALL_HEIGHT, base: range[0] } : { id, height: WALL_HEIGHT }
  // Always empty (SPEC v8.1 Q2): walls come up by copy and paste.
  commit('Add level', (draft) => void draft.levels.push(level))
  useUI.getState().setActiveLevel(id)
  return true
}

// Adding between two levels (v14 rule 18).

/** Halfway between two bases, to LEVEL_BASE_STEP: where a level added above a level starts. */
const betweenBase = (low: number, high: number): number => tidy(Math.round((low + high) / 2 / LEVEL_BASE_STEP) * LEVEL_BASE_STEP)

/**
 * The stack with a new level between `id` and the level above it (rule 18): halfway between them, as tall as a wall, or
 * as the room under the level above when that is less, but never under LEVEL_HEIGHT_MIN. It may reach into the level above
 * (a level may overlap the one right below it, v13 rule 6). A stacked level above keeps its base, so it does not move. Its
 * levels, or the reason it cannot stand: a side under LEVEL_GAP_MIN, or a break of rule 6.
 */
function betweenLevels(doc: HouseDoc, id: Id, newId: Id): { problem: string } | { level: Level; levels: Level[] } {
  const above = doc.levels[levelIndex(doc, id) + 1]
  const low = levelBase(doc, id)
  const high = levelBase(doc, above.id)
  const base = betweenBase(low, high)
  if (base - low < LEVEL_GAP_MIN - 1e-9 || high - base < LEVEL_GAP_MIN - 1e-9) {
    return { problem: `${levelName(doc, id)} and the storey above need ${LEVEL_GAP_MIN} m on each side of a new storey` }
  }
  // The room rounded down to the height step, so the new level's height is one the height field can show.
  const room = tidy(Math.floor(tidy(high - base - SLAB_THICKNESS) / LEVEL_HEIGHT_STEP + 1e-9) * LEVEL_HEIGHT_STEP)
  const level: Level = { id: newId, height: tidy(Math.max(LEVEL_HEIGHT_MIN, Math.min(WALL_HEIGHT, room))), base }
  // A stacked level above would move onto the new level's top, unless its base is pinned where it stands.
  const levels = doc.levels.map((one) =>
    one.id === above.id && one.base === undefined && Math.abs(base + level.height + SLAB_THICKNESS - high) > 1e-9 ? { ...one, base: high } : { ...one },
  )
  levels.splice(levelIndex(doc, id) + 1, 0, level)
  const problem = stackProblem(doc, levels)
  return problem ? { problem } : { level, levels }
}

/** Why "Add level above" cannot be used on this level, as the button's title says, or null (rule 18). */
export function addLevelAboveProblem(doc: HouseDoc, id: Id): string | null {
  if (levelIndex(doc, id) < 0) return 'No such storey'
  if (doc.levels.length >= MAX_LEVELS) return `A house has at most ${MAX_LEVELS} storeys`
  if (!levelAbove(doc, id)) return null
  const plan = betweenLevels(doc, id, 'new level')
  return 'problem' in plan ? plan.problem : null
}

/**
 * "Add level above" (rule 18): a level between this one and the level above it, or on top of the stack when this is the
 * top one (as addLevel). The new level becomes active. False, and a toast saying why, when it cannot be added.
 */
export function addLevelAbove(id: Id): boolean {
  const { doc, commit } = useHouse.getState()
  const problem = addLevelAboveProblem(doc, id)
  if (problem) {
    useUI.getState().toast(problem)
    return false
  }
  if (!levelAbove(doc, id)) return addLevel()
  const plan = betweenLevels(doc, id, crypto.randomUUID())
  if ('problem' in plan) {
    useUI.getState().toast(plan.problem)
    return false
  }
  commit('Add level', (draft) => {
    draft.levels = plan.levels
    // v56: a cut through the slab above the new level keeps its rim's paint there.
    carryRims(doc, draft)
  })
  useUI.getState().setActiveLevel(plan.level.id)
  return true
}

/**
 * Removes a level and everything on it (and its walls' openings) in one commit; the levels above drop down.
 * The ground cannot be deleted. A level that had anything on it leaves a toast that offers to undo.
 * Refused (false, and a toast) when a tall wall coming down would leave an opening past its top.
 */
export function deleteLevel(id: Id): boolean {
  const { doc, commit } = useHouse.getState()
  const index = levelIndex(doc, id)
  if (index <= 0) return false
  const name = levelName(doc, id)
  const hadContents = levelContents(doc, id) > 0
  // v13: a stacked level right above drops onto the level below, unless that breaks a level's place (rule 6): then
  // it keeps where it was, as a base of its own, and so does everything above it.
  let levels = doc.levels.filter((level) => level.id !== id)
  const next = doc.levels[index + 1]
  const pinned = next && next.base === undefined && newlyMisplaced(doc, { levels }) ? levelBase(doc, next.id) : undefined
  if (pinned !== undefined) levels = levels.map((level) => (level.id === next.id ? { ...level, base: pinned } : level))
  const after: HouseDoc = { ...doc, levels }
  // A tall wall from below that comes down must still hold its openings.
  for (const opening of Object.values(doc.openings)) {
    const wall = doc.walls[opening.wallId]
    if (!wall || wall.levelId === id || (wall.height === undefined && wall.heightTo === undefined)) continue
    const { height, heightTo } = tallAfterDelete(doc, after, wall, id)
    const top = tidy(bottomOf(wall) + opening.sill + opening.height)
    if (top > wallTop(after, { ...wall, height, heightTo }) + 1e-9) {
      useUI.getState().toast(`An opening on ${levelName(doc, wall.levelId)} reaches ${top.toFixed(1)} m; lower it first`)
      return false
    }
  }
  const walls: HouseDoc['walls'] = {}
  for (const wall of Object.values(doc.walls)) {
    if (wall.levelId === id) continue
    const kept: Wall = { ...wall }
    delete kept.height
    delete kept.heightTo
    walls[wall.id] = wall.height === undefined && wall.heightTo === undefined ? wall : Object.assign(kept, tallAfterDelete(doc, after, wall, id))
  }
  const overlap = tallOverlap(doc, { ...after, walls })
  if (overlap) {
    useUI.getState().toast(overlap)
    return false
  }
  commit(`Delete ${name}`, (draft) => {
    draft.levels.splice(index, 1)
    if (pinned !== undefined) draft.levels[index].base = pinned
    for (const wall of Object.values(draft.walls)) {
      if (wall.levelId === id) {
        delete draft.walls[wall.id]
        continue
      }
      // A tall wall that reached into the stack loses what is gone, in this same commit.
      if (wall.height === undefined && wall.heightTo === undefined) continue
      const kept = tallAfterDelete(doc, after, doc.walls[wall.id], id)
      delete wall.height
      delete wall.heightTo
      Object.assign(wall, kept)
    }
    // v44 (SPEC v44 F7): an opening goes with the last wall it stood on.
    keepOpenings(doc, draft)
    for (const kind of ['floors', 'roofs', 'columns', 'railings', 'stairs', 'voids', 'shapes', 'furniture'] as const) {
      const items: Record<Id, { id: Id; levelId: Id }> = draft[kind]
      for (const item of Object.values(items)) {
        if (item.levelId === id) delete items[item.id]
      }
    }
    // v56 (SPEC v56 rule 3): the paint of a cut's rim goes with the slab it was in, and stays with the others.
    carryRims(doc, draft)
    // v13 rule 15: a repeat drops the members that went with the level, and goes when none is left.
    dropMissingMembers(draft)
  })
  const ui = useUI.getState()
  ui.setActiveLevel(doc.levels[index - 1].id)
  if (hadContents) {
    const after = useHouse.getState().doc
    // Undo only while the delete is still the last change; later work must not be undone by an old toast.
    ui.toast(`${name} deleted`, {
      label: 'Undo',
      run: () => {
        if (useHouse.getState().doc === after) useHouse.getState().undo()
      },
    })
  }
  return true
}

/**
 * Why a level cannot take this wall height (clamped to 2.4..4 m), as a toast says it, or null when it can.
 * Only an opening that would stick out of the top of its wall (its own level's walls, or tall walls that
 * follow this level) refuses it. v5: an opening that a floor slab above now covers is not refused; it
 * shows red until lowered.
 */
export function levelHeightProblem(doc: HouseDoc, id: Id, height: number): string | null {
  const index = levelIndex(doc, id)
  if (index < 0) return null
  const next = tidy(Math.min(LEVEL_HEIGHT_MAX, Math.max(LEVEL_HEIGHT_MIN, height)))
  const changed: HouseDoc = { ...doc, levels: doc.levels.map((level) => (level.id === id ? { ...level, height: next } : level)) }
  // v44 (SPEC v44 F7): no opening that stood may stop standing (too tall for its wall, or through a floor that moved).
  const broken = newlyBroken(doc, changed)
  if (broken) return brokenText(changed, broken)
  const through = newlyThrough(doc, changed)
  if (through) return reachesText(changed, through)
  return hangProblem(doc, changed) ?? tallOverlap(doc, changed)
}

/**
 * v24 (SPEC H11): why a change to the levels cannot stand for the walls' bottoms, or null: a wall whose bottom would end up
 * above its level's new bound (wallBaseMax). One already above it before the change does not count.
 */
function hangProblem(before: HouseDoc, after: HouseDoc): string | null {
  for (const wall of Object.values(after.walls)) {
    const bottom = bottomOf(wall)
    if (bottom > wallBaseMax(after, wall) + 1e-9 && bottom <= wallBaseMax(before, wall) + 1e-9) {
      return `A wall on ${levelName(after, wall.levelId)} hangs at ${bottom} m; lower it first`
    }
  }
  return null
}

/**
 * Sets a level's wall height, clamped to 2.4..4 m; the levels above move with it.
 * Refused (false, and a toast) where levelHeightProblem says so.
 */
export function setLevelHeight(id: Id, height: number): boolean {
  const { doc, commit } = useHouse.getState()
  const index = levelIndex(doc, id)
  if (index < 0) return false
  const next = tidy(Math.min(LEVEL_HEIGHT_MAX, Math.max(LEVEL_HEIGHT_MIN, height)))
  if (next === doc.levels[index].height) return false
  const problem = levelHeightProblem(doc, id, next) ?? levelHeightPlaceProblem(doc, id, next)
  if (problem) {
    useUI.getState().toast(problem)
    return false
  }
  // v20: the level's flat roofs' tops move with its height, and their parapets with them (SPEC v20 rule 2).
  const roofTops = Object.values(doc.roofs)
    .filter((roof) => roof.levelId === id)
    .map((roof) => [roof.id, roofTopOnLevel(doc, roof)] as const)
  commit(`Set ${levelName(doc, id)} height`, (draft) => {
    draft.levels[index].height = next
    for (const [roofId, before] of roofTops) carryParapets(draft, roofId, before)
    // v17: a low wall no lower than its level's new height is a full wall (SPEC v17 rule 1: low is under the level's).
    for (const wall of Object.values(draft.walls)) if (wall.levelId === id && wall.low !== undefined && wall.low >= next - 1e-9) delete wall.low
  })
  return true
}

// Levels at heights of their own (v13 rule 6).

/** Base steps of the "Starts at" field. */
export const LEVEL_BASE_STEP = 0.05
/** How far above where it would stack a level may be lifted. */
const LIFT_MAX = 6

/**
 * The levels that break their place rule: at least LEVEL_GAP_MIN above the level below, and over the top (plus slab)
 * of the level two below, since a level may overlap only the one right below it. A stacked house breaks none.
 */
function misplaced(doc: Pick<HouseDoc, 'levels'>): Set<Id> {
  const full = doc as HouseDoc
  const out = new Set<Id>()
  doc.levels.forEach((level, i) => {
    if (i === 0) return
    const base = levelBase(doc, level.id)
    const lowest = Math.max(
      levelBase(doc, doc.levels[i - 1].id) + LEVEL_GAP_MIN,
      i >= 2 ? levelTop(full, doc.levels[i - 2].id) + SLAB_THICKNESS : -Infinity,
    )
    if (base < lowest - 1e-9) out.add(level.id)
  })
  return out
}

/** The first level the change makes break its place rule (one that broke it before does not count), or null. */
function newlyMisplaced(before: Pick<HouseDoc, 'levels'>, after: Pick<HouseDoc, 'levels'>): Id | null {
  const old = misplaced(before)
  return [...misplaced(after)].find((id) => !old.has(id)) ?? null
}

/** The levels with this one's base set (or, at its stacked base, left out so it stacks as before). */
function withBase(doc: HouseDoc, id: Id, base: number | undefined): HouseDoc['levels'] {
  return doc.levels.map((level) => {
    if (level.id !== id) return level
    const next = { ...level }
    if (base === undefined) delete next.base
    else next.base = base
    return next
  })
}

/** Where the level would start if it had no base of its own. */
const stackedBase = (doc: HouseDoc, id: Id): number => levelBase({ levels: withBase(doc, id, undefined) }, id)

/**
 * Why a change to the levels cannot stand, as a toast says it, or null: a level that now breaks its place rule, an
 * opening sticking out of the top of a tall wall that follows a level, or a tall wall now rising into a wall.
 */
function stackProblem(doc: HouseDoc, levels: HouseDoc['levels']): string | null {
  const changed: HouseDoc = { ...doc, levels }
  const broken = newlyMisplaced(doc, changed)
  if (broken) return `${levelName(changed, broken)} would be too close to the storey under it; move it first`
  // v44 (SPEC v44 F7): no opening that stood may stop standing.
  const stops = newlyBroken(doc, changed)
  if (stops) return brokenText(changed, stops)
  const through = newlyThrough(doc, changed)
  if (through) return reachesText(changed, through)
  return hangProblem(doc, changed) ?? tallOverlap(doc, changed)
}

/** Why the level cannot take this wall height for the levels' places (rule 6), or null. For the level arrow's preview. */
export function levelHeightPlaceProblem(doc: HouseDoc, id: Id, height: number): string | null {
  const next = tidy(Math.min(LEVEL_HEIGHT_MAX, Math.max(LEVEL_HEIGHT_MIN, height)))
  const levels = doc.levels.map((level) => (level.id === id ? { ...level, height: next } : level))
  const broken = newlyMisplaced(doc, { levels })
  return broken ? `${levelName(doc, broken)} would be too close to the storey under it; move it first` : null
}

/**
 * The bases the level can start at (rule 6), in LEVEL_BASE_STEP steps: at least LEVEL_GAP_MIN over the level below
 * and over the top of the level two below; at most where every level above (the stacked ones move with it, the ones
 * with a base stay) still keeps its own rule, and never more than LIFT_MAX over where it would stack.
 * Null for the ground (and an unknown level); max below min when nothing is allowed.
 */
export function levelBaseRange(doc: HouseDoc, id: Id): [min: number, max: number] | null {
  const index = levelIndex(doc, id)
  if (index <= 0) return null
  const below = doc.levels[index - 1]
  const twoBelow = doc.levels[index - 2]
  let low = levelBase(doc, below.id) + LEVEL_GAP_MIN
  if (twoBelow) low = Math.max(low, levelTop(doc, twoBelow.id) + SLAB_THICKNESS)
  const first = Math.ceil(tidy(low / LEVEL_BASE_STEP))
  const last = Math.floor(tidy((stackedBase(doc, id) + LIFT_MAX) / LEVEL_BASE_STEP))
  const before = misplaced(doc)
  const above = new Set(doc.levels.slice(index + 1).map((level) => level.id))
  // Each rule of a level above bounds this base on one side only, so the bases that keep them all are one stretch.
  let min = Infinity
  let max = -Infinity
  for (let step = first; step <= last; step++) {
    const base = tidy(step * LEVEL_BASE_STEP)
    const broken = [...misplaced({ levels: withBase(doc, id, base) })].some((other) => above.has(other) && !before.has(other))
    if (broken) continue
    min = Math.min(min, base)
    max = base
  }
  return Number.isFinite(min) ? [min, max] : [tidy(first * LEVEL_BASE_STEP), tidy(first * LEVEL_BASE_STEP - LEVEL_BASE_STEP)]
}

/**
 * Starts the level at this height (rule 6), clamped to levelBaseRange and to LEVEL_BASE_STEP steps: one commit
 * "Level height". At the height it would stack at, the base is left out, so the level saves as before. Stacked levels
 * above move with it; levels with a base stay. Refused (false, and a toast) when no base is allowed, or a tall wall
 * that follows a level would lose an opening or rise into a wall.
 */
export function setLevelBase(id: Id, base: number): boolean {
  const { doc, commit } = useHouse.getState()
  const range = levelBaseRange(doc, id)
  if (!range) return false
  const [min, max] = range
  if (max < min) {
    useUI.getState().toast(`${levelName(doc, id)} has no room to move; change the storeys around it first`)
    return false
  }
  const next = tidy(Math.min(max, Math.max(min, Math.round(tidy(base / LEVEL_BASE_STEP)) * LEVEL_BASE_STEP)))
  const stored = Math.abs(next - stackedBase(doc, id)) <= 1e-9 ? undefined : next
  if (stored === levelOf(doc, id).base) return false
  const levels = withBase(doc, id, stored)
  const problem = stackProblem(doc, levels)
  if (problem) {
    useUI.getState().toast(problem)
    return false
  }
  commit('Level height', (draft) => {
    const level = draft.levels[levelIndex(draft, id)]
    if (stored === undefined) delete level.base
    else level.base = stored
  })
  return true
}

/** Moves the active level one up (+1) or down (-1); nothing at either end. */
export function stepActiveLevel(step: 1 | -1): void {
  const { doc } = useHouse.getState()
  const index = activeLevel(doc, useUI.getState().activeLevelId).index + step
  if (index >= 0 && index < doc.levels.length) useUI.getState().setActiveLevel(doc.levels[index].id)
}

/**
 * Whatever removed it (delete, undo, load), the active level falls back to the ground. v38: subscribed by the store
 * (its module's end), so that nothing the store imports needs the store made first.
 */
export function keepActiveLevel(doc: HouseDoc): void {
  const { activeLevelId, setActiveLevel } = useUI.getState()
  if (levelIndex(doc, activeLevelId) < 0) setActiveLevel(GROUND_LEVEL_ID)
}

// The column tool's height follows the active level: switching levels, or changing the active
// level's height, resets it to that height. The card can still set another height for the next columns. v38: the
// store subscribes it, with keepActiveLevel.
let followed = { id: GROUND_LEVEL_ID, height: WALL_HEIGHT }
export function followActiveLevel(): void {
  const { id, height } = activeLevel(useHouse.getState().doc, useUI.getState().activeLevelId)
  if (id === followed.id && height === followed.height) return
  followed = { id, height }
  useUI.getState().setColumnSettings({ height })
}
