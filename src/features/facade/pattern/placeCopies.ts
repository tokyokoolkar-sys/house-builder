// v36 (SPEC v36 rule 6): where each copy of a pattern's cell stands on a face. Pure: no React, no three, deterministic.
// Face metres: x along from the face's start (the wall's start node), y up from its bottom.
import { PATTERN_COPIES_MAX } from '../../../core/constants'
import type { FacadePattern } from '../../../core/types'
import { clearOf, faceRect, regionOf, type DriverFace, type FaceRect, type PatternFace } from './drivers'
import { applyRules } from './rules'

/** One copy of the cell: its centre on the face and what the layout and the rules make of it. */
export interface Copy {
  x: number
  y: number
  /** metres out of the face */
  push: number
  /** degrees about the cell's vertical axis, and about its horizontal axis along the face */
  turn: number
  tilt: number
  /** the size rules' scale, 1 when none */
  scale: number
  shade: number
  /** a panel's open ratio from the rules; null when none sets it */
  open: number | null
  /** the layout's stretch of the cell across and up (stretch and count fits) */
  scaleX: number
  scaleY: number
  /** it crosses the face's (or band's) edge or, cut at openings, an opening's clear rectangle: drawn as its own cut geometry */
  clipped: boolean
}

/** The least pitch the layout takes, metres (a cell and its joint never shrink below it). */
const PITCH_MIN = 0.005
const EPS = 1e-9

/** The pitch (cell and joint) and the cell's stretch along one direction of a span. */
function pitchOf(fit: FacadePattern['fit'], size: number, joint: number, span: number, count: number): { pitch: number; scale: number } {
  const natural = Math.max(size + joint, PITCH_MIN)
  if (fit === 'fixed' || span <= 0) return { pitch: natural, scale: 1 }
  const n = fit === 'count' ? Math.max(1, Math.round(count)) : Math.max(1, Math.round(span / natural))
  const pitch = span / n
  return { pitch, scale: pitch / natural }
}

const fraction = (value: number) => {
  const part = value % 1
  const kept = part < 0 ? part + 1 : part
  return kept >= 1 ? 0 : kept
}
/** The whole part fraction leaves: value − fraction(value), an integer. */
const turns = (value: number) => Math.round(value - fraction(value))
const overlaps = (a: FaceRect, b: FaceRect) => a.x0 < b.x1 - EPS && b.x0 < a.x1 - EPS && a.y0 < b.y1 - EPS && b.y0 < a.y1 - EPS
const inside = (a: FaceRect, b: FaceRect) => a.x0 >= b.x0 - EPS && a.x1 <= b.x1 + EPS && a.y0 >= b.y0 - EPS && a.y1 <= b.y1 + EPS

/**
 * Every copy of the pattern on the face (SPEC v36 rule 6), row by row from the bottom, each row from the face's start.
 * The layout fills the band (or the whole face): row j shifts sideways by j·rowOffset pitches and column i up by
 * i·colOffset pitches (each mod 1, after the offsets). A copy whose box (after its own scale, before its turn) lies
 * wholly off the face or band is left out, and one the rules omit; one crossing their edge is clipped. At openings,
 * "skip" leaves out a copy meeting a clear rectangle and "cut" keeps it clipped (unless it lies wholly inside one).
 * Stops at `cap` copies (PATTERN_COPIES_MAX; v38 a wrap's, that many per face).
 */
export function placeCopies(pattern: FacadePattern, face: PatternFace, cap = PATTERN_COPIES_MAX): Copy[] {
  const driverFace: DriverFace = pattern.band ? { ...face, band: pattern.band } : face
  const region = regionOf(driverFace)
  // What is drawn: the band within the face.
  const whole = faceRect(face)
  const shown: FaceRect = { x0: Math.max(region.x0, whole.x0), y0: Math.max(region.y0, 0), x1: Math.min(region.x1, whole.x1), y1: Math.min(region.y1, face.height) }
  if (shown.x1 - shown.x0 <= EPS || shown.y1 - shown.y0 <= EPS) return []
  const { cell } = pattern
  const across = pitchOf(pattern.fit, cell.w, pattern.jointX, region.x1 - region.x0, pattern.countX)
  const up = pitchOf(pattern.fit, cell.h, pattern.jointY, region.y1 - region.y0, pattern.countY)
  const clears = face.openings.map(clearOf)
  const cols = Math.ceil((region.x1 - region.x0) / across.pitch) + 1
  const rows = Math.ceil((region.y1 - region.y0) / up.pitch) + 1
  // v38 (SPEC v38 rule 13): fixed-size columns over a whole face stand from face metre 0 wherever the face starts (a
  // wrap's, so no copy moves when walls before it come or go); a refit layout and a band's stand from their start.
  const anchor = pattern.fit === 'fixed' && !pattern.band ? -region.x0 : 0
  const out: Copy[] = []
  for (let j = -1; j <= rows; j++) {
    const unanchored = j * pattern.rowOffset + pattern.offsetX / across.pitch
    const shifted = unanchored + anchor / across.pitch
    const shiftX = fraction(shifted)
    // Each column's colOffset counted from the anchor, so a column keeps its rise wherever the face starts (the same
    // count as before on a face from 0).
    const first = turns(unanchored) - turns(shifted)
    for (let i = -1; i <= cols; i++) {
      const shiftY = fraction((i + first) * pattern.colOffset + pattern.offsetY / up.pitch)
      const x = region.x0 + across.pitch * (i + 0.5 + shiftX)
      const y = region.y0 + up.pitch * (j + 0.5 + shiftY)
      const rules = applyRules(pattern.rules, x, y, driverFace)
      if (rules.omit) continue
      const halfW = (cell.w * across.scale * rules.scale) / 2
      const halfH = (cell.h * up.scale * rules.scale) / 2
      const box: FaceRect = { x0: x - halfW, y0: y - halfH, x1: x + halfW, y1: y + halfH }
      if (!overlaps(box, shown)) continue
      let clipped = !inside(box, shown)
      const met = clears.filter((clear) => overlaps(box, clear))
      if (met.length) {
        if (pattern.atOpenings === 'skip' || met.some((clear) => inside(box, clear))) continue
        clipped = true
      }
      const { push, turn, tilt, scale, shade, open } = rules
      out.push({ x, y, push, turn, tilt, scale, shade, open, scaleX: across.scale, scaleY: up.scale, clipped })
      if (out.length >= cap) return out
    }
  }
  return out
}
