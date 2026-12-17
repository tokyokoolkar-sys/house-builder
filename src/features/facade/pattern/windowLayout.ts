// v36 E2 review (SPEC v36 rule 14): a face drawn in windows (a screen, one window per segment of its line). The face is
// laid out once, kept by value, and each window judges only the copies that can reach it; a copy crossing a window's
// edge (a joint) is cut on each side. The cut copies are counted once over the whole face, and at most PATTERN_CUT_MAX
// of them, the first in the layout's order, are cut, as on a wall's face: the rest are not drawn. Pure: no React.
import { Matrix4, Vector3 } from 'three'
import { PATTERN_COPIES_MAX, PATTERN_CUT_MAX } from '../../../core/constants'
import type { FacadePattern } from '../../../core/types'
import { faceRect, type PatternFace } from './drivers'
import { partMatrix } from './partGeometry'
import { drawnCopies } from './patternDraw'
import { placeCopies, type Copy } from './placeCopies'

/** A stretch of the face, face metres along it. */
export interface FaceWindow {
  x0: number
  x1: number
  /** v38 (SPEC v38 rule 13): the stretch's own top, face metres up (a wrap's lower wall); the face's when left out */
  y1?: number
}

/**
 * The pattern as a window of its face judges it: its band (the whole face without one) narrowed to the window, so the
 * copies, the cut region and the outer boxes are those of that stretch. Only the judging: the layout is the pattern's.
 */
export function windowed(pattern: FacadePattern, face: PatternFace, window: FaceWindow): FacadePattern {
  const band = pattern.band ?? faceRect(face)
  const y1 = window.y1 === undefined ? band.y1 : Math.min(band.y1, window.y1)
  return { ...pattern, band: { x0: Math.max(band.x0, window.x0), x1: Math.min(band.x1, window.x1), y0: band.y0, y1 } }
}

/** Layouts kept by value: a few faces, each laid out once however many windows, walker boxes and cards read it. */
const layouts = new Map<string, Copy[]>()
const LAYOUTS_KEPT = 8

/** The face's layout (placeCopies, up to `cap` copies), kept by value; shared, so never changed by its readers. */
export function layoutOf(pattern: FacadePattern, face: PatternFace, cap = PATTERN_COPIES_MAX): Copy[] {
  const key = JSON.stringify([pattern, face, cap])
  const kept = layouts.get(key)
  if (kept) {
    layouts.delete(key)
    layouts.set(key, kept)
    return kept
  }
  const placed = placeCopies(pattern, face, cap)
  layouts.set(key, placed)
  if (layouts.size > LAYOUTS_KEPT) layouts.delete(layouts.keys().next().value!)
  return placed
}

/** What one window draws: its copies as drawn (whole or clipped), and of the clipped ones those cut. */
export interface WindowDraw {
  copies: Copy[]
  cut: Copy[]
}

export interface WindowedLayout {
  windows: WindowDraw[]
  /** copies drawn, each once however many windows it reaches */
  copies: number
  /** of them, cut at a window's edge, the band's or the face's, each once */
  clipped: number
  /** the layout stopped at its cap */
  stopped: boolean
  /** v38: the copies it stops at (PATTERN_COPIES_MAX; a wrap's, that many per face) */
  cap: number
}

const CORNERS = [-0.5, 0.5].flatMap((x) => [-0.5, 0.5].flatMap((y) => [-0.5, 0.5].map((z) => new Vector3(x, y, z))))

/** How far any part of any copy can reach from the copy's place on the face, metres: a bound, whatever its turn. */
function reachOf(pattern: FacadePattern, placed: readonly Copy[]): number {
  const matrix = new Matrix4()
  const corner = new Vector3()
  let radius = 0
  for (const part of pattern.cell.parts) {
    partMatrix(part, matrix)
    for (const unit of CORNERS) radius = Math.max(radius, corner.copy(unit).applyMatrix4(matrix).length())
  }
  const scale = placed.reduce((most, c) => Math.max(most, Math.abs(c.scale) * Math.max(Math.abs(c.scaleX), Math.abs(c.scaleY), 1)), 0)
  return radius * scale + 1e-6
}

/** A copy and its place in the layout. */
type Placed = Copy & { at: number }

/**
 * The face laid out once and judged per window (SPEC v36 rule 14): each window's copies as drawnCopies judges them
 * there, the cut copies capped over the whole face (PATTERN_CUT_MAX distinct copies, the layout's first), and the
 * counts with a copy that crosses a window's edge counted once. Laid out up to `cap` copies.
 */
export function windowedLayout(pattern: FacadePattern, face: PatternFace, windows: readonly FaceWindow[], top?: number, cap = PATTERN_COPIES_MAX): WindowedLayout {
  const placed = layoutOf(pattern, face, cap)
  const tagged: Placed[] = placed.map((copy, at) => ({ ...copy, at }))
  const reach = reachOf(pattern, placed)
  const drawnAt = new Set<number>()
  const clippedAt = new Set<number>()
  const judged = windows.map((window) => {
    const near = tagged.filter((copy) => copy.x >= window.x0 - reach && copy.x <= window.x1 + reach)
    const drawn = drawnCopies(windowed(pattern, face, window), face, near, top) as Placed[]
    for (const copy of drawn) {
      drawnAt.add(copy.at)
      if (copy.clipped) clippedAt.add(copy.at)
    }
    return drawn
  })
  const cutAt = new Set([...clippedAt].sort((a, b) => a - b).slice(0, PATTERN_CUT_MAX))
  return {
    windows: judged.map((copies) => ({ copies, cut: copies.filter((copy) => copy.clipped && cutAt.has(copy.at)) })),
    copies: drawnAt.size,
    clipped: clippedAt.size,
    stopped: placed.length >= cap,
    cap,
  }
}
