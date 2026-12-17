// v36 (SPEC v36 rule 11): the face a wall side's pattern covers, as the engine reads it, and the card's counts line.
// Face metres: x along from the wall's start node, y up from the wall's bottom (phase A's engine). Pure.
import { PATTERN_COPIES_MAX, PATTERN_CUT_MAX } from '../../../core/constants'
import type { FacadePattern } from '../../../core/types'
import { patternFaceOf } from '../facadeGeometry'
import type { PatternFace } from '../pattern/drivers'
import { drawnCopies } from '../pattern/patternDraw'
import { placeCopies } from '../pattern/placeCopies'
import { windowedLayout, type FaceWindow } from '../pattern/windowLayout'

/** A wall's face: its length along the wall, its height from its bottom to its top, and its openings' outlines (the drawing's own). */
export const wallPatternFace = patternFaceOf

/** The face as text, so a card recounts only when the face itself changes. */
export const faceKey = (face: PatternFace): string => JSON.stringify(face)

export interface PatternCounts {
  /** copies placed */
  copies: number
  /** of them, cut at an edge or an opening */
  clipped: number
  /** the layout stopped at its cap (rule 3) */
  stopped: boolean
  /** v38: the copies it stops at, when not PATTERN_COPIES_MAX (a wrap's, that many per face) */
  cap?: number
}

/**
 * The copies as the wall draws them (v36 merge: the drawing's own judgement of what is cut, skipped or left out). v36
 * E2 review: a face drawn in windows (a screen's segments) counts as it is drawn, a copy cut at a joint once.
 */
export function patternCounts(pattern: FacadePattern, face: PatternFace, windows?: readonly FaceWindow[]): PatternCounts {
  if (windows) {
    const { copies, clipped, stopped } = windowedLayout(pattern, face, windows)
    return { copies, clipped, stopped }
  }
  const placed = placeCopies(pattern, face)
  const copies = drawnCopies(pattern, face, placed)
  return { copies: copies.length, clipped: copies.filter((copy) => copy.clipped).length, stopped: placed.length >= PATTERN_COPIES_MAX }
}

/** A count with a space between thousands: "20 000". */
export const thousands = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')

/** The counts line: "1 020 copies · 52 cut". */
export function countsText({ copies, clipped }: PatternCounts): string {
  const main = `${thousands(copies)} ${copies === 1 ? 'copy' : 'copies'}`
  return clipped ? `${main} · ${thousands(clipped)} cut` : main
}

/** The warnings of rules 3 and 7, in that order. */
export function countWarnings({ clipped, stopped, cap }: PatternCounts): string[] {
  const out: string[] = []
  if (stopped) out.push(`Stopped at ${thousands(cap ?? PATTERN_COPIES_MAX)} copies`)
  if (clipped > PATTERN_CUT_MAX) out.push(`Only ${thousands(PATTERN_CUT_MAX)} cut copies are drawn`)
  return out
}
