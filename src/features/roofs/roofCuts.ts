// v42 (SPEC v42 rule F5): what is cut out of a flat roof so that no two surfaces lie in one plane: where the level
// above stands at the roof's height (its rooms' slabs and its drawn floors), and where a later flat roof of the roof's
// own level, on the same base, is drawn instead. Pure.
import { AUTO_FLOOR_Y, SLAB_THICKNESS } from '../../core/constants'
import { levelBase, levelIndex, levelTop } from '../../core/levels'
import type { HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { isHidden } from '../../core/lockFlags'
import { drawnOf, levelSlabOutlines, remembered } from '../floors/fit'
import { drawnStyle, FLAT_THICKNESS } from './roofGeometry'
import { flatRoofOutline } from './surface'

/** a roof reaching less than this far into a slab's thickness does not count as at its height */
const UNDER = 0.0025

/**
 * True when the roof's slab shares height with the slab of the level above (its underside to its top). v43 (SPEC v43
 * J3): any of it, not only its underside, since a terrace's edge now lies on the wall face as the slab's does, and so
 * would share the slab's side where both are drawn.
 */
function underTheLevelAbove(doc: HouseDoc, roof: RoofShape): boolean {
  const above = doc.levels[levelIndex(doc, roof.levelId) + 1]
  if (!above) return false
  const bottom = levelTop(doc, roof.levelId) + (roof.baseOffset ?? 0)
  const top = bottom + (roof.slabThickness ?? FLAT_THICKNESS)
  const floor = levelBase(doc, above.id)
  return bottom <= floor + AUTO_FLOOR_Y && top >= floor - SLAB_THICKNESS + UNDER
}

/**
 * The outlines cut out of a flat roof's slab; none for a pitched roof (part 2) and for a roof nothing stands on.
 * `aboveDrawn`: the level above is drawn (it is not above the active level); while it is not, nothing of it stands on
 * the roof, so it cuts nothing. Hidden floors and roofs are not drawn either, so they cut nothing.
 */
export function roofCuts(doc: HouseDoc, roof: RoofShape, aboveDrawn = true): Vec2[][] {
  if (drawnStyle(roof) !== 'flat') return []
  return remembered(doc, `roof:${roof.id}:${aboveDrawn ? 'all' : 'alone'}`, roof, () => [
    ...(aboveDrawn ? aboveCuts(doc, roof) : []),
    ...laterRoofs(doc, roof),
  ])
}

/** F5: the slabs and flat floors of the level above, where the roof lies at their height. */
function aboveCuts(doc: HouseDoc, roof: RoofShape): Vec2[][] {
  if (!underTheLevelAbove(doc, roof)) return []
  const above = doc.levels[levelIndex(doc, roof.levelId) + 1]
  const floors = Object.values(doc.floors).filter((floor) => floor.levelId === above.id && floor.height <= 0 && !isHidden(doc, 'floor', floor))
  return [...levelSlabOutlines(doc, above.id), ...floors.map((floor) => drawnOf(doc, floor))]
}

/** F5b: the later flat roofs of the roof's level on the same base, drawn where they overlap it. */
function laterRoofs(doc: HouseDoc, roof: RoofShape): Vec2[][] {
  const cuts: Vec2[][] = []
  let later = false
  for (const other of Object.values(doc.roofs)) {
    if (other.id === roof.id) {
      later = true
      continue
    }
    if (!later || other.levelId !== roof.levelId || drawnStyle(other) !== 'flat' || (other.baseOffset ?? 0) !== (roof.baseOffset ?? 0)) continue
    if (isHidden(doc, 'roof', other)) continue
    cuts.push(flatRoofOutline(doc, other))
  }
  return cuts
}
