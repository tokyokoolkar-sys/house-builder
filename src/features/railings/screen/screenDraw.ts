// v36 (SPEC v36 rule 14): where a screen draws its face. Face-local x along the unfolded line, y up from the railing's
// foot, z out of the face → the level's space, the cells centred on the line (moved back by half the cell's depth).
// v38 (SPEC v38 rules 1 and 5): the line is drawn in stretches cut at its bends over RAILING_CORNER_TURN; a straight
// stretch with its segment's frame as in v36, a bent one copy by copy (polylineBend).
import { Matrix4, Vector3 } from 'three'
import type { FacadePattern, Railing } from '../../../core/types'
import type { PatternFace } from '../../facade/pattern/drivers'
import { polylineBend, type FaceBend } from '../../facade/pattern/faceBend'
import { copyPlace } from '../../facade/pattern/patternDraw'
import type { Copy } from '../../facade/pattern/placeCopies'
import { windowedLayout, type FaceWindow, type WindowDraw } from '../../facade/pattern/windowLayout'
import { screenFace, screenPattern, screenSegments, screenStretches, segmentOut, type ScreenSegment } from './screenFace'

/** A segment's frame for PatternFace: right-handed (along, up, out), never mirrored, so both faces read alike. */
export function segmentMatrix(segment: ScreenSegment, base: number, depth: number): Matrix4 {
  const [ox, oz] = segmentOut(segment)
  return new Matrix4()
    .makeBasis(new Vector3(segment.ux, 0, segment.uz), new Vector3(0, 1, 0), new Vector3(ox, 0, oz))
    .setPosition(segment.a.x, base, segment.a.z)
    .multiply(new Matrix4().makeTranslation(-segment.s0, 0, -depth / 2))
}

/** One PatternFace of a screen: its stretch of the face, where it stands, and its copies as the whole line judged them. */
export interface ScreenDraw {
  pattern: FacadePattern
  face: PatternFace
  window: FaceWindow
  /** face-local → the level's space (a bent stretch: none, its copies placed by `bend`) */
  frame: Matrix4
  /** a bent stretch's copy-by-copy placing; null for a straight one */
  bend: FaceBend | null
  drawn: WindowDraw
  /** a copy's face-local space → the level's space */
  place: (copy: Copy) => Matrix4
}

/**
 * What a screen draws: one face per stretch (SPEC v38 rule 5), the line laid out once (v36 E2 review); none without a
 * pattern or height.
 */
export function screenDraws(railing: Pick<Railing, 'kind' | 'facade' | 'nodes' | 'height'>, base: number): ScreenDraw[] {
  const pattern = screenPattern(railing)
  const face = screenFace(railing)
  if (!pattern || face.height <= 0) return []
  const stretches = screenStretches(screenSegments(railing.nodes))
  const windows = stretches.map((stretch) => ({ x0: stretch.s0, x1: stretch.s1 }))
  const layout = windowedLayout(pattern, face, windows)
  const depth = pattern.cell.d
  return stretches.map(({ segments }, i) => {
    if (segments.length === 1) {
      const frame = segmentMatrix(segments[0], base, depth)
      return { pattern, face, window: windows[i], frame, bend: null, drawn: layout.windows[i], place: () => frame.clone() }
    }
    const bend = polylineBend([segments[0].a, ...segments.map((segment) => segment.b)], segments[0].s0, base, depth / 2)
    return { pattern, face, window: windows[i], frame: new Matrix4(), bend, drawn: layout.windows[i], place: (copy) => copyPlace(bend, pattern.cell, copy) }
  })
}
