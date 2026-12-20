// v44 (SPEC v44 P2): how far up an opening shows. One running up through a floor reaches past its wall's top on purpose,
// so it is cut by the walls under it, storey by storey, not by its own wall alone.
import { useSyncExternalStore } from 'react'
import { bottomOf, levelBase, levelRelation } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { HouseDoc, Opening, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { cutHeight, subscribeCuts } from '../walls/cutStore'
import { openingTopFor } from './limit'
import { standingOf } from './runs'

/**
 * How far up the opening may show, from its wall's bottom, for hiddenByCut. `drawn` is how tall a wall is drawn from its
 * bottom (its cut), or null when its level is not drawn. An opening on its own storey: its wall's cut. One running up
 * through a floor: up to the drawn top of the walls under it on each storey it reaches, going on up only while every
 * wall under it is drawn whole; it stops at the first storey that is cut or not drawn, so there it hides as any opening
 * taller than its wall's cut.
 */
export function openingCut(doc: HouseDoc, opening: Opening, drawn: (wall: Wall) => number | null): number {
  const wall = doc.walls[opening.wallId]
  const own = wall ? (drawn(wall) ?? 0) : 0
  const { carriers } = wall ? standingOf(doc, opening) : { carriers: [] }
  const storeys = Math.max(0, ...carriers.map((c) => c.storey))
  if (!wall || storeys === 0) return own
  const base = levelBase(doc, wall.levelId) + bottomOf(wall)
  let top = own
  for (let storey = 0; storey <= storeys; storey++) {
    const under = carriers.filter((c) => c.storey === storey).map((c) => ({ wall: c.wall, height: drawn(c.wall) }))
    if (under.some((u) => u.height === null)) return top
    top = Math.min(...under.map((u) => levelBase(doc, u.wall.levelId) + bottomOf(u.wall) + u.height! - base))
    if (under.some((u) => u.height! < openingTopFor(doc, u.wall) - 1e-6)) return top
  }
  return top
}

/** How tall a wall is drawn right now (cutHeight), or null when its level is above the active one and so not drawn. */
function drawnNow(wall: Wall): number | null {
  const { doc } = useHouse.getState()
  return levelRelation(doc, wall.levelId, useUI.getState().activeLevelId) === 'above' ? null : cutHeight(wall.id)
}

/** openingCut as drawn right now; 0 for no opening. Re-renders only when the answer changes. */
export function useOpeningCut(opening: Opening | undefined): number {
  return useSyncExternalStore(subscribeCuts, () => (opening ? openingCut(useHouse.getState().doc, opening, drawnNow) : 0))
}
