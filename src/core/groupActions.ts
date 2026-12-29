// The group's actions (SPEC v8 Q13–Q18), shared by the gizmo, the group card and the clipboard.
import { create } from 'zustand'
import { floorOutline } from '../features/floors/floorOutline'
import { followingNote, unfollowed } from '../features/follow/group'
import { furnitureCorners } from '../features/furniture/furniturePose'
import { shapePlanCorners } from '../features/shapes/geometry'
import { polyline } from '../features/walls/arc'
import { clipShapes, extractGroup, insertClip, isEmptyClip, type Clip, type InsertOptions, type Placement } from './group'
import { levelIndex, stairRise } from './levels'
import { withRiders } from './standing'
import { stairFootprint } from './stairs'
import { useHouse } from './store'
import { subscribeToolKey } from './toolKeys'
import type { HouseDoc, Id, Selection, Stair, Vec2 } from './types'
import { useUI } from './ui'

/**
 * The corners a stair covers, its climb measured as stairRise does (v13: its own climb, else up to the next level's
 * floor from its bottom), so that a stair turns about the middle of what it covers, not about its foot. A stair
 * whose level the clip or the house lacks gives its foot.
 */
function stairCorners(clip: Clip, stair: Stair): Vec2[] {
  const { doc } = useHouse.getState()
  const known = clip.levels.some((one) => one.id === stair.levelId) && levelIndex(doc, stair.levelId) >= 0
  return known ? stairFootprint(stair, stairRise(doc, stair)) : [stair.at]
}

/**
 * Every point of the clip's plan: wall curves, outlines, column feet, stair footprints, room pins, the boxes round shapes.
 * v50: not those that only came along with their floor or roof, which lie within it: a turn stays about what is selected.
 */
export function clipPoints(clip: Clip): Vec2[] {
  const riding = new Set(clip.hosted)
  return [
    ...clip.walls.flatMap((wall) => polyline(wall)),
    ...clip.floors.flatMap((f) => floorOutline(f)),
    ...clip.voids.flatMap((v) => floorOutline(v)),
    ...clip.roofs.flatMap((r) => r.nodes),
    ...clip.columns.map((c) => c.at),
    ...clip.stairs.flatMap((s) => stairCorners(clip, s)),
    ...clip.rooms.map((r) => r.at),
    ...clipShapes(clip).flatMap((shape) => (riding.has(shape.id) ? [] : shapePlanCorners(shape))),
    // v18: a piece's body corners.
    ...(clip.furniture ?? []).flatMap((f) => furnitureCorners(f)),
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
  // v50: a roof's cut set down where no roof has room for it is not made; the message for it is the commit's own.
  const { shapes } = useHouse.getState().doc
  const made = result.selected.filter(({ kind, id }) => kind !== 'shape' || Object.hasOwn(shapes, id))
  if (!made.length && result.selected.length) return false
  useUI.getState().setSelected(made)
  return true
}

/** The selected objects, copied out (walls with their openings). */
export const selectedClip = () => extractGroup(useHouse.getState().doc, useUI.getState().selected)

/**
 * What a move takes along: the selection, and for a lone platform what stands on it (SPEC v13 rule 12), as if it were
 * selected too.
 */
export const movingClip = (doc: HouseDoc, selected: readonly Selection[]): Clip => extractGroup(doc, unfollowed(doc, withRiders(doc, unfollowed(doc, selected))), { move: true }).clip

/** v48 (SPEC v48 rule 6): a selection of followers' parts alone has no move or turn of its own; the toast says why. */
function refusedFollowing(): boolean {
  const note = followingNote(useHouse.getState().doc, useUI.getState().selected)
  if (note) useUI.getState().toast(note)
  return note !== null
}

/** A lone platform that moved, turned or mirrored with what stands on it stays the selection (SPEC v13 rule 12, v14 rule 3). */
function keepPlatform(done: boolean, selected: readonly Selection[]): boolean {
  if (done && selected.length === 1 && selected[0].kind === 'floor') useUI.getState().setSelected([...selected])
  return done
}

/** Moves the group by `offset`, all or nothing. A lone platform stays the selection when it carried others. */
export function moveGroup(offset: Vec2): boolean {
  if (refusedFollowing()) return false
  const { selected } = useUI.getState()
  const moved = commitClip('Move', movingClip(useHouse.getState().doc, selected), { centre: { x: 0, z: 0 }, offset }, { replace: true })
  return keepPlatform(moved, selected)
}

/**
 * Turns the group about its footprint's centre; positive turns +x toward +z. A lone platform turns with what stands on it
 * (SPEC v14 rule 3), as a move carries it.
 */
export function rotateGroup(angle: number): boolean {
  if (refusedFollowing()) return false
  const { selected } = useUI.getState()
  const clip = movingClip(useHouse.getState().doc, selected)
  return keepPlatform(commitClip('Rotate', clip, { centre: clipCentre(clip), angle }, { replace: true }), selected)
}

/**
 * Whether the selection has something to turn (SPEC v9 Q8): a lone room is drawn by its walls, and a
 * door or window turns with its wall, so neither turns alone.
 */
export function canTurn(doc: HouseDoc, selected: readonly Selection[]): boolean {
  if (selected.length === 1 && selected[0].kind === 'room') return false
  return !isEmptyClip(extractGroup(doc, unfollowed(doc, selected)).clip)
}

export const WITH_THEIR_WALL = 'Doors and windows go with their wall'
/** Several doors and windows alone: there is nothing of them to copy, mirror or keep. */
export const goWithWalls = (selected: readonly Selection[]) => selected.length > 1 && selected.every(({ kind }) => kind === 'opening')

export const canTurnSelection = () => canTurn(useHouse.getState().doc, useUI.getState().selected)

/**
 * A quarter turn of the selection, seen from above. With +x to the right, +z runs down the screen, so a
 * positive angle (+x toward +z) turns clockwise: right. While a copy waits it is that which turns, not the one it was made of.
 */
export const turnSelection = (way: 'left' | 'right') => turnPlacing(way) || rotateGroup(way === 'right' ? Math.PI / 2 : -Math.PI / 2)

/** 'x' mirrors left↔right (across the line along z), 'z' front↔back. A lone platform mirrors with what stands on it (v14 rule 3). */
export function mirrorGroup(mirror: 'x' | 'z'): boolean {
  if (refusedFollowing()) return false
  const { selected } = useUI.getState()
  const clip = movingClip(useHouse.getState().doc, selected)
  return keepPlatform(commitClip('Mirror', clip, { centre: clipCentre(clip), mirror }, { replace: true }), selected)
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
  /** v57 (SPEC v57 rule 12): quarter turns to the right, 0 to 3 */
  turns?: number
  /** v57: the saved part it is, for one that is */
  part?: Id
}

/** `opening`: the saved part whose door or window the opening tool holds, for that waits on a wall and not as a group. */
export const usePlacing = create<{ placing: Placing | null; opening: Id | null }>()(() => ({ placing: null, opening: null }))

export const startPlacing = (placing: Placing) => usePlacing.setState({ placing, opening: null })
export const cancelPlacing = () => usePlacing.setState({ placing: null })

/** Turns what waits a quarter; false where nothing does. */
export function turnPlacing(way: 'left' | 'right'): boolean {
  const { placing } = usePlacing.getState()
  if (placing) usePlacing.setState({ placing: { ...placing, turns: ((placing.turns ?? 0) + (way === 'right' ? 1 : 3)) % 4 } })
  return placing !== null
}

// The buttons a finger has for R and Esc.
subscribeToolKey('R', () => turnPlacing('right'))
subscribeToolKey('Escape', () => {
  if (!usePlacing.getState().placing) return false
  cancelPlacing()
  return true
})
