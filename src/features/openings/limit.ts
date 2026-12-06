// How high an opening may reach: what stands on top of its wall decides, at the opening's own spot.
import { OPENING_TOP_MARGIN, SLAB_THICKNESS } from '../../core/constants'
import { pointInPolygon } from '../../core/geometry'
import { levelBase, wallTop } from '../../core/levels'
import type { HouseDoc, Opening, Wall } from '../../core/types'
import { slabCovers } from '../floors/slab'
import { baseOf } from '../roofs/handles'
import { offsetOutline } from '../roofs/outline'
import { reachFromOutline, roofSink } from '../roofs/roofGeometry'
import { wallPointAt } from '../walls'

/** float noise in a sum of heights */
const SAME = 1e-6
const tidy = (metres: number) => Math.round(metres * 1e6) / 1e6

/** A limit as a toast or card names it: down to the centimetre, so that the number named can be reached. */
export const shownMetres = (metres: number): number => Math.floor(metres * 100 + SAME) / 100

/**
 * The highest an opening centred at `offset` may reach, in metres from its wall level's floor.
 * Flush with the wall's own top, unless a level starts there and something of it hangs down at
 * that spot: its floor slab (10 cm of wall stays visible under it), or a terrace (up to its underside).
 */
export function openingTopFor(doc: HouseDoc, wall: Wall, offset: number): number {
  const top = wallTop(doc, wall)
  const base = levelBase(doc, wall.levelId)
  const above = doc.levels.findIndex((level) => Math.abs(levelBase(doc, level.id) - (base + top)) <= SAME)
  // No level starts at the wall's top (the top of the stack, or a tall wall ending between floors).
  if (above < 1) return top

  const p = wallPointAt(wall, offset)
  if (slabCovers(doc, doc.levels[above].id, p)) return tidy(top - SLAB_THICKNESS - OPENING_TOP_MARGIN)

  const under = doc.levels[above - 1].id
  return Object.values(doc.roofs)
    .filter(
      (roof) =>
        roof.levelId === under &&
        // Only a flat roof under another level hangs.
        roofSink(roof, true) > 0 &&
        pointInPolygon(p, offsetOutline(roof.nodes, roof.bulges, reachFromOutline(roof.overhang))),
    )
    .reduce((limit, roof) => Math.min(limit, tidy(baseOf(roof, doc) - base)), top)
}

/**
 * The limit an opening already stands above, or null. A later change (a new slab, a lower wall)
 * can leave one there: it is not refused, only shown in red until an edit brings it down.
 */
export function overLimit(doc: HouseDoc, opening: Opening): number | null {
  const wall = doc.walls[opening.wallId]
  if (!wall) return null
  const limit = openingTopFor(doc, wall, opening.offset)
  return opening.sill + opening.height > limit + SAME ? limit : null
}

/** What the selected opening's card warns of, or null when the opening stands within its limit. */
export function overLimitText(doc: HouseDoc, opening: Opening): string | null {
  const limit = overLimit(doc, opening)
  return limit === null ? null : `Too tall here: lower it to ${shownMetres(limit)} m`
}
