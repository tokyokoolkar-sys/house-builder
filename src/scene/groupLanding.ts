// v46 (SPEC v46 rule 26): where a group being moved, turned or pasted lands, the shape each of its floors with Smooth
// blend takes there, for its ghost (GroupGhost).
import { BLEND_LIVE_MS } from '../core/constants'
import { placeFloor, type Clip, type Placement } from '../core/group'
import type { FloorShape, HouseDoc, Id, Vec2 } from '../core/types'
import { blendedOutline, type Grow } from '../features/floors/blend'
import { SLOW_MOVES } from '../features/floors/blendDrag'
import { floorOutline } from '../features/floors/floorOutline'

/** the floors' outlines as drawn, before they reach the walls (the ghost's walls are where they will be, not these) */
const plain: Grow = (...[, floor]) => floorOutline(floor)

/**
 * v46 (SPEC v46 rule 26): where a floor with Smooth blend lands, the shape it takes there, placed: rounded, and fused
 * with the floors it meets there (the group's own included). None when no floor of the group blends.
 */
export function landedOutlines(doc: HouseDoc, floors: readonly FloorShape[], placement: Placement, levels: Record<Id, Id> | undefined, replaces: boolean): Map<Id, Vec2[]> {
  const out = new Map<Id, Vec2[]>()
  if (!floors.some((f) => f.smoothBlend)) return out
  // A paste lands beside what is there, under ids the house does not use.
  const fresh = (id: Id) => {
    let key = `landing:${id}`
    while (Object.hasOwn(doc.floors, key)) key += "'"
    return key
  }
  const moved = floors.map((f) => ({ ...placeFloor(f, placement), id: replaces ? f.id : fresh(f.id), levelId: levels?.[f.levelId] ?? f.levelId }))
  const house: HouseDoc = { ...doc, floors: { ...doc.floors, ...Object.fromEntries(moved.map((f) => [f.id, f])) } }
  floors.forEach((f, i) => {
    const landed = house.floors[moved[i].id]
    if (f.smoothBlend) out.set(f.id, blendedOutline(house, landed, plain(house, landed), plain))
  })
  return out
}

/** per group on the move (its clip), in the house it moves in: how many of its moves in a row took longer than BLEND_LIVE_MS */
const slowMoves = new WeakMap<Clip, { doc: HouseDoc; slow: number }>()

/**
 * landedOutlines for a group's ghost, latched as a drag is (rule 26): once working the landing out takes longer than
 * BLEND_LIVE_MS on SLOW_MOVES moves in a row, the ghost traces the floors' plain outlines for the rest of the gesture
 * (until its ghost goes, endLanding, or the house changes).
 */
export function landedFor(clip: Clip, doc: HouseDoc, placement: Placement, levels: Record<Id, Id> | undefined, replaces: boolean): Map<Id, Vec2[]> {
  const known = slowMoves.get(clip)
  const slow = known?.doc === doc ? known.slow : 0
  if (slow >= SLOW_MOVES || !clip.floors.some((f) => f.smoothBlend)) return new Map()
  const started = performance.now()
  const out = landedOutlines(doc, clip.floors, placement, levels, replaces)
  slowMoves.set(clip, { doc, slow: performance.now() - started > BLEND_LIVE_MS ? slow + 1 : 0 })
  return out
}

/** The group's ghost went (the gesture ended or was given up): its next gesture rounds again. */
export const endLanding = (clip: Clip): void => void slowMoves.delete(clip)
