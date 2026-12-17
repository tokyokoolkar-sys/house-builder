// v36 (SPEC v36 rule 8): a pattern layer's outer boxes, which the walker meets and Measure hits: one per run of the
// shown rectangle (the band within the face), runs broken at each opening's clear span that reaches into it, as the
// old kinds' layers break at the openings they skip. Pure: no React, no three. Face metres, as placeCopies'.
import type { FacadePattern } from '../../../core/types'
import { clearOf, faceRect, regionOf, type FaceRect, type PatternFace } from './drivers'
import type { Copy } from './placeCopies'

/** An outer box on the face: its rectangle, and its depth out of the face (metres). */
export interface OuterBox extends FaceRect {
  depth: number
  /** v36 E2 (a face seen from both sides, a screen): where the box starts, behind the face (metres, below 0); 0 without */
  back?: number
}

/** The thinnest a box is, metres: copies pushed back into the face still have a layer to meet. */
const DEPTH_MIN = 0.005
const EPS = 1e-9

/** The band within the face (the whole face without one); null when they do not meet. */
export function shownRect(pattern: FacadePattern, face: PatternFace): FaceRect | null {
  const region = regionOf(pattern.band ? { ...face, band: pattern.band } : face)
  const whole = faceRect(face)
  const shown = { x0: Math.max(region.x0, whole.x0), y0: Math.max(region.y0, 0), x1: Math.min(region.x1, whole.x1), y1: Math.min(region.y1, face.height) }
  return shown.x1 - shown.x0 > EPS && shown.y1 - shown.y0 > EPS ? shown : null
}

/** How deep the layer stands out of the face: gap + the cell's depth + the most any copy is pushed. */
export function layerDepth(pattern: FacadePattern, copies: readonly Copy[], gap: number): number {
  const push = copies.reduce((most, copy) => Math.max(most, copy.push), copies.length ? -Infinity : 0)
  return Math.max(DEPTH_MIN, gap + pattern.cell.d + push)
}

/**
 * v36 E2 review: how far the copies of a face seen from both sides (a screen) reach, out of and back behind it: from the
 * gap and the least push to the gap, the cell's depth and the most push, never thinner than DEPTH_MIN. A wall's layer
 * never comes here: there a cell pushed back goes into the wall (layerDepth).
 */
function twoSidedDepth(pattern: FacadePattern, copies: readonly Copy[], gap: number): { back: number; depth: number } {
  const pushes = copies.length ? copies.map((copy) => copy.push) : [0]
  const back = gap + Math.min(...pushes)
  return { back, depth: Math.max(back + DEPTH_MIN, gap + pattern.cell.d + Math.max(...pushes)) }
}

/**
 * The layer's outer boxes on its face (SPEC v36 rule 8), from the face's start along. None when nothing is shown. v36
 * E2 review: a face seen from both sides (`twoSided`, a screen) has boxes that hold its copies pushed back as well as
 * out, tight to them; a wall's (the default) are as before.
 */
export function outerBoxes(pattern: FacadePattern, face: PatternFace, copies: readonly Copy[], gap: number, twoSided = false): OuterBox[] {
  const shown = shownRect(pattern, face)
  if (!shown) return []
  const both = twoSided ? twoSidedDepth(pattern, copies, gap) : null
  const depth = both ? both.depth : layerDepth(pattern, copies, gap)
  const back = both && both.back !== 0 ? { back: both.back } : {}
  let runs: [number, number][] = [[shown.x0, shown.x1]]
  for (const clear of face.openings.map(clearOf)) {
    if (clear.y1 <= shown.y0 || clear.y0 >= shown.y1) continue
    runs = runs.flatMap(([from, to]): [number, number][] => {
      if (clear.x1 <= from || clear.x0 >= to) return [[from, to]]
      const out: [number, number][] = []
      if (from < clear.x0) out.push([from, clear.x0])
      if (to > clear.x1) out.push([clear.x1, to])
      return out
    })
  }
  return runs.filter(([from, to]) => to - from > EPS).map(([x0, x1]) => ({ x0, x1, y0: shown.y0, y1: shown.y1, depth, ...back }))
}
