// v48 (SPEC v48 rules 12-20): what a follower's parts are, worked out from its source as the house has it: only the
// fields its pair decides (where each part is and its size), the rest staying each part's own (settle.ts). A pure
// function of a house, so a drag's preview can ask it too.
import { hasLevelAbove, levelAbove } from '../../core/levels'
import type { Column, FloorShape, Follower, HouseDoc, Railing, RoofShape } from '../../core/types'
import { storedBulges } from '../floors/floorOutline'
import { sourceOf } from './links'
import { floorAlone, insetOutline, tidyOutline } from './path'

/** A floor's fields a pair decides. */
export type FloorMade = Pick<FloorShape, 'levelId' | 'nodes' | 'height'> & { bulges: number[] | undefined }
export type RoofMade = Pick<RoofShape, 'levelId' | 'nodes' | 'bulges' | 'overhangs'> & Partial<Pick<RoofShape, 'style' | 'baseOffset' | 'highEdge' | 'pitchDeg'>>
export type ColumnMade = Pick<Column, 'levelId' | 'at' | 'height'> & { base: number | undefined }
export type RailingMade = Pick<Railing, 'levelId' | 'nodes' | 'height' | 'kind'> & { base: number | undefined }

export type Made =
  | { kind: 'floor'; parts: FloorMade[] }
  | { kind: 'roof'; parts: RoofMade[] }
  | { kind: 'column'; parts: ColumnMade[] }
  | { kind: 'railing'; parts: RailingMade[] }

/** The parts, and when there are none, why (shown in the source's "Followed by" row, SPEC v48 rule 10). */
export type Derived = Made & { reason?: string }

export const NO_LEVEL_ABOVE = 'Add a level above first'
export const DOES_NOT_FIT = 'Does not fit'

/** The follower's parts as its source has them now; none (with the reason) when nothing fits (rule 13). */
export function derive(doc: HouseDoc, follower: Follower): Derived {
  const source = sourceOf(doc, follower)
  switch (follower.pair) {
    case 'floor-floor':
      return floorAbove(doc, follower.inset, source as FloorShape)
    case 'wall-floor':
    case 'floor-roof':
    case 'wall-roof':
      return { kind: follower.pair === 'wall-floor' ? 'floor' : 'roof', parts: [], reason: DOES_NOT_FIT }
    case 'wall-columns':
    case 'floor-columns':
    case 'roof-columns':
      return { kind: 'column', parts: [], reason: DOES_NOT_FIT }
    case 'wall-facade':
    case 'floor-facade':
    case 'roof-facade':
      return { kind: 'railing', parts: [], reason: DOES_NOT_FIT }
  }
}

/** SPEC v48 rule 15: the source's outline (rule 12), pulled in by Inset, as a floor on the level directly above. */
function floorAbove(doc: HouseDoc, inset: number, source: FloorShape): Derived {
  const above = hasLevelAbove(doc, source.levelId) ? levelAbove(doc, source.levelId) : null
  if (!above) return { kind: 'floor', parts: [], reason: NO_LEVEL_ABOVE }
  const outline = insetOutline(floorAlone(doc, source), inset)
  if (!outline) return { kind: 'floor', parts: [], reason: DOES_NOT_FIT }
  const { nodes, bulges } = tidyOutline(outline)
  return { kind: 'floor', parts: [{ levelId: above.id, nodes, bulges: storedBulges(bulges), height: 0 }] }
}
