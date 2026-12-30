// v44 (SPEC v44 P2): how far up an opening shows. One running up through a floor reaches past its wall's top on purpose,
// so it is cut by the walls under it, storey by storey, not by its own wall alone.
import { useSyncExternalStore } from 'react'
import { bottomOf, levelBase, levelRelation } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { HouseDoc, Opening, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { houseView } from '../../core/view'
import { cutHeight, subscribeCuts } from '../walls/cutStore'
import { openingTopFor } from './limit'
import { standingOf } from './runs'

/** How far up an opening shows, from its wall's bottom: `cut` for hiddenByCut, and `clip`, where its glass is cut off. */
export interface OpeningCut {
  cut: number
  clip: number | null
}

/**
 * How far up the opening may show. `drawn` is how tall a wall is drawn from its bottom (its cut), or null when its level
 * is not drawn. While every wall under it is drawn whole it shows, however tall: one up into the gable of a wall that rises
 * to its roof, and one that is too tall since its wall or roof was made lower, which is red (SPEC v44 rule 4). Else as far as
 * its own wall's cut; one running up through a floor, up to the drawn top of the walls under it on each storey it reaches,
 * going on up only while every wall under it is drawn whole: it hides as any opening taller than its wall's cut. Where the next
 * storey is not drawn (a level above the active one) it is not hidden, so it can be seen and edited on its own level: its
 * glass is drawn cut off at the walls' drawn top (`clip`), its handles where it really ends.
 */
export function openingCut(doc: HouseDoc, opening: Opening, drawn: (wall: Wall) => number | null): OpeningCut {
  const wall = doc.walls[opening.wallId]
  if (!wall) return { cut: 0, clip: null }
  const own = drawn(wall) ?? 0
  const head = opening.sill + opening.height
  const isWhole = (one: Wall, height: number) => height >= openingTopFor(doc, one) - 1e-6
  const { carriers } = standingOf(doc, opening)
  const storeys = Math.max(0, ...carriers.map((c) => c.storey))
  if (storeys === 0) return { cut: isWhole(wall, own) ? Math.max(own, head) : own, clip: null }
  const base = levelBase(doc, wall.levelId) + bottomOf(wall)
  let top = own
  for (let storey = 0; storey <= storeys; storey++) {
    const under = carriers.filter((c) => c.storey === storey).map((c) => ({ wall: c.wall, height: drawn(c.wall) }))
    if (under.some((u) => u.height === null)) return { cut: Infinity, clip: top }
    top = Math.min(...under.map((u) => levelBase(doc, u.wall.levelId) + bottomOf(u.wall) + u.height! - base))
    if (under.some((u) => !isWhole(u.wall, u.height!))) return { cut: top, clip: null }
  }
  return { cut: Math.max(top, head), clip: null }
}

/** The house as it is drawn, with the copies of its repeats, which have openings too. */
const shown = () => houseView(useHouse.getState().doc)

/** How tall a wall is drawn right now (cutHeight), or null when its level is above the active one and so not drawn. */
function drawnNow(wall: Wall): number | null {
  const doc = shown()
  return levelRelation(doc, wall.levelId, useUI.getState().activeLevelId) === 'above' ? null : cutHeight(wall.id)
}

/** openingCut's `cut` as drawn right now; 0 for no opening. Re-renders only when the answer changes. */
export function useOpeningCut(opening: Opening | undefined): number {
  return useSyncExternalStore(subscribeCuts, () => (opening ? openingCut(shown(), opening, drawnNow).cut : 0))
}

/** openingCut's `clip` as drawn right now. */
export function useOpeningClip(opening: Opening): number | null {
  return useSyncExternalStore(subscribeCuts, () => openingCut(shown(), opening, drawnNow).clip)
}
