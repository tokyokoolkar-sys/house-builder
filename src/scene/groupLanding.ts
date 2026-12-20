// v46 (SPEC v46 rule 26): where a group being moved, turned or pasted lands, the shape each of its floors with Smooth
// blend takes there, for its ghost (GroupGhost).
import { placeFloor, type Placement } from '../core/group'
import type { FloorShape, HouseDoc, Id, Vec2 } from '../core/types'
import { blendedOutline, type Grow } from '../features/floors/blend'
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
  const moved = floors.map((f) => ({ ...placeFloor(f, placement), id: replaces ? f.id : `landing:${f.id}`, levelId: levels?.[f.levelId] ?? f.levelId }))
  const house: HouseDoc = { ...doc, floors: { ...doc.floors, ...Object.fromEntries(moved.map((f) => [f.id, f])) } }
  floors.forEach((f, i) => {
    const landed = house.floors[moved[i].id]
    if (f.smoothBlend) out.set(f.id, blendedOutline(house, landed, plain(house, landed), plain))
  })
  return out
}
