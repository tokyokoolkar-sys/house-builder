// The group's actions (SPEC v8 Q13–Q18), shared by the gizmo, the group card and the clipboard.
import { create } from 'zustand'
import { shapePlanCorners } from '../features/shapes/geometry'
import { polyline } from '../features/walls/arc'
import { SLAB_THICKNESS } from './constants'
import { clipShapes, extractGroup, insertClip, isEmptyClip, type Clip, type InsertOptions, type Placement } from './group'
import { stairFootprint } from './stairs'
import { useHouse } from './store'
import type { HouseDoc, Id, Selection, Stair, Vec2 } from './types'
import { useUI } from './ui'

/**
 * The corners a stair covers, its climb measured as stairClimb does (the level and its slab), so that a stair
 * turns about the middle of what it covers, not about its foot. A stair whose level the clip lacks gives its foot.
 */
function stairCorners(clip: Clip, stair: Stair): Vec2[] {
  const level = clip.levels.find((one) => one.id === stair.levelId)
  return level ? stairFootprint(stair, level.height + SLAB_THICKNESS) : [stair.at]
}

/** Every point of the clip's plan: wall curves, outlines, column feet, stair footprints, room pins, the boxes round shapes. */
export function clipPoints(clip: Clip): Vec2[] {
  return [
    ...clip.walls.flatMap((wall) => polyline(wall)),
    ...clip.floors.flatMap((f) => f.nodes),
    ...clip.voids.flatMap((v) => v.nodes),
    ...clip.roofs.flatMap((r) => r.nodes),
    ...clip.columns.map((c) => c.at),
    ...clip.stairs.flatMap((s) => stairCorners(clip, s)),
    ...clip.rooms.map((r) => r.at),
    ...clipShapes(clip).flatMap(shapePlanCorners),
  ]
}

/** The middle of the clip's footprint (its bounding box), rounded to the millimetre. */
export function clipCentre(clip: Clip): Vec2 {
  const points = clipPoints(clip)
  if (points.length === 0) return { x: 0, z: 0 }
  const xs = points.map((p) => p.x)
  const zs = points.map((p) => p.z)
  const mid = (values: number[]) => Math.round(((Math.min(...values) + Math.max(...values)) / 2) * 1000) / 1000
  return { x: mid(xs), z: mid(zs) }
}

const plural = (n: number) => (n === 1 ? '1 object' : `${n} objects`)

/**
 * Commits the clip at its new place as one undo step and selects the result; false, with the
 * reason in a toast and nothing changed, when it cannot be done (SPEC v8 Q25).
 */
export function commitClip(verb: string, clip: Clip, placement: Placement, options: InsertOptions): boolean {
  const house = useHouse.getState()
  const result = insertClip(house.doc, clip, placement, options)
  if ('error' in result) {
    useUI.getState().toast(result.error)
    return false
  }
  house.commit(`${verb} ${plural(result.selected.length)}`, (draft) => void Object.assign(draft, result.doc))
  useUI.getState().setSelected(result.selected)
  return true
}

/** The selected objects, copied out (walls with their openings). */
export const selectedClip = () => extractGroup(useHouse.getState().doc, useUI.getState().selected)

/** Moves the group by `offset`, all or nothing. */
export const moveGroup = (offset: Vec2) => commitClip('Move', selectedClip().clip, { centre: { x: 0, z: 0 }, offset }, { replace: true })

/** Turns the group about its footprint's centre; positive turns +x toward +z. */
export function rotateGroup(angle: number): boolean {
  const { clip } = selectedClip()
  return commitClip('Rotate', clip, { centre: clipCentre(clip), angle }, { replace: true })
}

/**
 * Whether the selection has something to turn (SPEC v9 Q8): a lone room is drawn by its walls, and a
 * door or window turns with its wall, so neither turns alone.
 */
export function canTurn(doc: HouseDoc, selected: readonly Selection[]): boolean {
  if (selected.length === 1 && selected[0].kind === 'room') return false
  return !isEmptyClip(extractGroup(doc, selected).clip)
}

export const canTurnSelection = () => canTurn(useHouse.getState().doc, useUI.getState().selected)

/**
 * A quarter turn of the selection, seen from above. With +x to the right, +z runs down the screen, so a
 * positive angle (+x toward +z) turns clockwise: right.
 */
export const turnSelection = (way: 'left' | 'right') => rotateGroup(way === 'right' ? Math.PI / 2 : -Math.PI / 2)

/** 'x' mirrors left↔right (across the line along z), 'z' front↔back. */
export function mirrorGroup(mirror: 'x' | 'z'): boolean {
  const { clip } = selectedClip()
  return commitClip('Mirror', clip, { centre: clipCentre(clip), mirror }, { replace: true })
}

/**
 * A group waiting to be placed (paste, duplicate): the clipboard feature shows it as a ghost under
 * the pointer and places it on a click (SPEC v8 Q16).
 */
export interface Placing {
  clip: Clip
  /** 'Paste' or 'Duplicate', for the commit's label */
  verb: string
  /** clip level id → level id in this house (paste onto the active level) */
  levels: Record<Id, Id>
  /** openings left out because their wall was not in the group */
  leftOut: number
}

export const usePlacing = create<{ placing: Placing | null }>()(() => ({ placing: null }))

export const startPlacing = (placing: Placing) => usePlacing.setState({ placing })
export const cancelPlacing = () => usePlacing.setState({ placing: null })
