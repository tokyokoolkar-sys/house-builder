// Storeys: where each level stands, which one the tools work on, and the changes to the list of levels.
import { useShallow } from 'zustand/react/shallow'
import {
  GROUND_LEVEL_ID,
  LEVEL_HEIGHT_MAX,
  LEVEL_HEIGHT_MIN,
  MAX_LEVELS,
  OPENING_TOP_MARGIN,
  SLAB_THICKNESS,
  WALL_HEIGHT,
} from './constants'
import { useHouse } from './store'
import type { HouseDoc, Id, Level } from './types'
import { useUI } from './ui'

/** Where a level is drawn relative to the active one: above is hidden, below is shown but inert. */
export type LevelRelation = 'below' | 'active' | 'above'

/** Rounds away float drift, so 3 + 2.7 + 0.1 steps stay exact enough to compare. */
const tidy = (metres: number) => Math.round(metres * 1e6) / 1e6

export const levelIndex = (doc: HouseDoc, id: Id): number => doc.levels.findIndex((level) => level.id === id)

/** The level, or the ground when the id is not (or no longer) one of the doc's. */
export function levelOf(doc: HouseDoc, id: Id): Level {
  return doc.levels[levelIndex(doc, id)] ?? doc.levels[0]
}

/** Metres from the lot to this level's floor: the heights of every level below, added up. */
export function levelBase(doc: HouseDoc, id: Id): number {
  const index = Math.max(0, levelIndex(doc, id))
  return tidy(doc.levels.slice(0, index).reduce((sum, level) => sum + level.height, 0))
}

export const levelHeight = (doc: HouseDoc, id: Id): number => levelOf(doc, id).height

/** Metres from the lot to this level's wall tops. */
export const levelTop = (doc: HouseDoc, id: Id): number => tidy(levelBase(doc, id) + levelHeight(doc, id))

export function levelRelation(doc: HouseDoc, id: Id, activeId: Id): LevelRelation {
  const index = Math.max(0, levelIndex(doc, id))
  const active = Math.max(0, levelIndex(doc, activeId))
  return index === active ? 'active' : index < active ? 'below' : 'above'
}

/** The highest an opening may reach on a level this tall: a strip of wall always stays above it. */
export const openingTopLimit = (height: number): number => tidy(height - OPENING_TOP_MARGIN)

/**
 * The highest an opening may reach on this level: 10 cm of wall below the top, and,
 * when a level stands above, also clear of its slab (which hangs SLAB_THICKNESS into this level).
 */
export function openingTopLimitOn(doc: HouseDoc, id: Id, height = levelHeight(doc, id)): number {
  return tidy(openingTopLimit(height) - (hasLevelAbove(doc, id) ? SLAB_THICKNESS : 0))
}

/** True when another level stands on this one, so its slab hangs into this level's top. */
export function hasLevelAbove(doc: HouseDoc, id: Id): boolean {
  const index = levelIndex(doc, id)
  return index >= 0 && index < doc.levels.length - 1
}

/** How many walls, floors, roofs, columns and stairs stand on this level. */
export function levelContents(doc: HouseDoc, id: Id): number {
  const on = (items: Record<Id, { levelId: Id }>) => Object.values(items).filter((item) => item.levelId === id).length
  return on(doc.walls) + on(doc.floors) + on(doc.roofs) + on(doc.columns) + on(doc.stairs)
}

/** The highest opening top (sill + height) on this level's walls, or 0 when it has none. */
export function tallestOpeningTop(doc: HouseDoc, id: Id): number {
  let top = 0
  for (const opening of Object.values(doc.openings)) {
    if (doc.walls[opening.wallId]?.levelId === id) top = Math.max(top, tidy(opening.sill + opening.height))
  }
  return top
}

/** The ground is "Ground"; the ones above are numbered from 1, as in "Level 1". */
export const levelName = (doc: HouseDoc, id: Id): string => {
  const index = levelIndex(doc, id)
  return index <= 0 ? 'Ground' : `Level ${index}`
}

// The active level.

export interface ActiveLevel {
  id: Id
  index: number
  base: number
  height: number
}

export function activeLevel(doc: HouseDoc, activeId: Id): ActiveLevel {
  const { id, height } = levelOf(doc, activeId)
  return { id, index: levelIndex(doc, id), base: levelBase(doc, id), height }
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
      relation: levelRelation(s.doc, levelId, activeId),
    })),
  )
}

/** The active level now, for event handlers and commits. */
export const currentLevel = (): ActiveLevel => activeLevel(useHouse.getState().doc, useUI.getState().activeLevelId)

// Changes to the stack. Each is one commit, so one undo step.

/**
 * The new level goes on top and becomes active. False (and a toast) when there are already MAX_LEVELS,
 * or when an opening on the top level would reach into the new level's slab.
 */
export function addLevel(copyWalls: boolean): boolean {
  const { doc, commit } = useHouse.getState()
  if (doc.levels.length >= MAX_LEVELS) {
    useUI.getState().toast(`A house has at most ${MAX_LEVELS} levels`)
    return false
  }
  const below = doc.levels.at(-1) as Level
  const top = tallestOpeningTop(doc, below.id)
  if (top > tidy(openingTopLimit(below.height) - SLAB_THICKNESS) + 1e-9) {
    useUI.getState().toast(`An opening on ${levelName(doc, below.id)} reaches ${top.toFixed(1)} m, into the new slab; lower it first`)
    return false
  }
  const id = crypto.randomUUID()
  commit(copyWalls ? 'Add level with walls' : 'Add level', (draft) => {
    draft.levels.push({ id, height: WALL_HEIGHT })
    if (!copyWalls) return
    // Walls only: openings, floors and the rest stay on the level below.
    for (const wall of Object.values(draft.walls)) {
      if (wall.levelId !== below.id) continue
      const copy = { ...structuredClone(wall), id: crypto.randomUUID(), levelId: id }
      draft.walls[copy.id] = copy
    }
  })
  useUI.getState().setActiveLevel(id)
  return true
}

/**
 * Removes a level and everything on it (and its walls' openings) in one commit; the levels above drop down.
 * The ground cannot be deleted. A level that had anything on it leaves a toast that offers to undo.
 */
export function deleteLevel(id: Id): boolean {
  const { doc, commit } = useHouse.getState()
  const index = levelIndex(doc, id)
  if (index <= 0) return false
  const name = levelName(doc, id)
  const hadContents = levelContents(doc, id) > 0
  commit(`Delete ${name}`, (draft) => {
    draft.levels.splice(index, 1)
    for (const wall of Object.values(draft.walls)) {
      if (wall.levelId === id) delete draft.walls[wall.id]
    }
    for (const opening of Object.values(draft.openings)) {
      if (!Object.hasOwn(draft.walls, opening.wallId)) delete draft.openings[opening.id]
    }
    for (const kind of ['floors', 'roofs', 'columns', 'stairs'] as const) {
      const items: Record<Id, { id: Id; levelId: Id }> = draft[kind]
      for (const item of Object.values(items)) {
        if (item.levelId === id) delete items[item.id]
      }
    }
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
 * Sets a level's height, clamped to 2.4..4 m; the levels above move with it.
 * Refused (false, and a toast) when an opening on the level would keep less than 10 cm of wall above it.
 */
export function setLevelHeight(id: Id, height: number): boolean {
  const { doc, commit } = useHouse.getState()
  const index = levelIndex(doc, id)
  if (index < 0) return false
  const next = tidy(Math.min(LEVEL_HEIGHT_MAX, Math.max(LEVEL_HEIGHT_MIN, height)))
  if (next === doc.levels[index].height) return false
  const top = tallestOpeningTop(doc, id)
  if (top > openingTopLimitOn(doc, id, next) + 1e-9) {
    useUI.getState().toast(`An opening on ${levelName(doc, id)} reaches ${top.toFixed(1)} m; lower it first`)
    return false
  }
  commit(`Set ${levelName(doc, id)} height`, (draft) => void (draft.levels[index].height = next))
  return true
}

/** Moves the active level one up (+1) or down (-1); nothing at either end. */
export function stepActiveLevel(step: 1 | -1): void {
  const { doc } = useHouse.getState()
  const index = activeLevel(doc, useUI.getState().activeLevelId).index + step
  if (index >= 0 && index < doc.levels.length) useUI.getState().setActiveLevel(doc.levels[index].id)
}

// Whatever removed it (delete, undo, load), the active level falls back to the ground.
useHouse.subscribe((state) => {
  const { activeLevelId, setActiveLevel } = useUI.getState()
  if (levelIndex(state.doc, activeLevelId) < 0) setActiveLevel(GROUND_LEVEL_ID)
})

// The column tool's height follows the active level: switching levels, or changing the active
// level's height, resets it to that height. The card can still set another height for the next columns.
let followed = { id: GROUND_LEVEL_ID, height: WALL_HEIGHT }
function followActiveLevel(): void {
  const { id, height } = activeLevel(useHouse.getState().doc, useUI.getState().activeLevelId)
  if (id === followed.id && height === followed.height) return
  followed = { id, height }
  useUI.getState().setColumnSettings({ height })
}
useHouse.subscribe(followActiveLevel)
useUI.subscribe(followActiveLevel)
