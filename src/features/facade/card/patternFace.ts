// v36 (SPEC v36 rule 11): the face a wall side's pattern covers, as the engine reads it, and the card's counts line.
// Face metres: x along from the wall's start node, y up from the wall's bottom (phase A's engine). Pure.
import { PATTERN_COPIES_MAX } from '../../../core/constants'
import { bottomOf, wallTop } from '../../../core/levels'
import type { FacadePattern, HouseDoc, Wall } from '../../../core/types'
import { arcLength } from '../../walls/arc'
import type { PatternFace } from '../pattern/drivers'
import { placeCopies } from '../pattern/placeCopies'

/** SPEC v36 rule 7: at most this many cut copies are drawn on a face; the card says when more are dropped. */
export const CLIPPED_COPIES_MAX = 2000

/** A wall's face: its length along the wall, its height from its bottom to its top, and its openings' outlines. */
export function wallPatternFace(doc: HouseDoc, wall: Wall): PatternFace {
  return {
    length: arcLength(wall),
    height: Math.max(0, wallTop(doc, wall) - bottomOf(wall)),
    openings: Object.values(doc.openings)
      .filter((opening) => opening.wallId === wall.id)
      .map((opening) => ({ x0: opening.offset - opening.width / 2, x1: opening.offset + opening.width / 2, y0: opening.sill, y1: opening.sill + opening.height })),
  }
}

/** The face as text, so a card recounts only when the face itself changes. */
export const faceKey = (face: PatternFace): string => JSON.stringify(face)

export interface PatternCounts {
  /** copies placed */
  copies: number
  /** of them, cut at an edge or an opening */
  clipped: number
  /** the layout stopped at PATTERN_COPIES_MAX (rule 3) */
  stopped: boolean
}

export function patternCounts(pattern: FacadePattern, face: PatternFace): PatternCounts {
  const copies = placeCopies(pattern, face)
  return { copies: copies.length, clipped: copies.filter((copy) => copy.clipped).length, stopped: copies.length >= PATTERN_COPIES_MAX }
}

/** A count with a space between thousands: "20 000". */
export const thousands = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')

/** The counts line: "1 020 copies · 52 cut". */
export function countsText({ copies, clipped }: PatternCounts): string {
  const main = `${thousands(copies)} ${copies === 1 ? 'copy' : 'copies'}`
  return clipped ? `${main} · ${thousands(clipped)} cut` : main
}

/** The warnings of rules 3 and 7, in that order. */
export function countWarnings({ clipped, stopped }: PatternCounts): string[] {
  const out: string[] = []
  if (stopped) out.push(`Stopped at ${thousands(PATTERN_COPIES_MAX)} copies`)
  if (clipped > CLIPPED_COPIES_MAX) out.push(`Only ${thousands(CLIPPED_COPIES_MAX)} cut copies are drawn`)
  return out
}
