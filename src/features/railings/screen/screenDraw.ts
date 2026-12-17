// v36 (SPEC v36 rule 14): where a screen's segment draws its stretch of the face. Face-local x along the unfolded line,
// y up from the railing's foot, z out of the face → the level's space: the segment's own frame at its start, moved back
// by its start along the line (s0) and by half the cell's depth, so the cells stand centred on the line.
import { Matrix4, Vector3 } from 'three'
import type { FacadePattern, Railing } from '../../../core/types'
import type { PatternFace } from '../../facade/pattern/drivers'
import type { Copy } from '../../facade/pattern/placeCopies'
import { windowedLayout, type FaceWindow, type WindowDraw } from '../../facade/pattern/windowLayout'
import { screenFace, screenPattern, screenSegments, segmentOut, type ScreenSegment } from './screenFace'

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
  /** face-local → the level's space */
  frame: Matrix4
  drawn: WindowDraw
  /** a copy's face-local space → the level's space (the frame, here the same for every copy) */
  place: (copy: Copy) => Matrix4
}

/** What a screen draws: one face per segment, the line laid out once (v36 E2 review); none without a pattern or height. */
export function screenDraws(railing: Pick<Railing, 'kind' | 'facade' | 'nodes' | 'height'>, base: number): ScreenDraw[] {
  const pattern = screenPattern(railing)
  const face = screenFace(railing)
  if (!pattern || face.height <= 0) return []
  const segments = screenSegments(railing.nodes)
  const windows = segments.map((segment) => ({ x0: segment.s0, x1: segment.s1 }))
  const layout = windowedLayout(pattern, face, windows)
  return segments.map((segment, i) => {
    const frame = segmentMatrix(segment, base, pattern.cell.d)
    return { pattern, face, window: windows[i], frame, drawn: layout.windows[i], place: () => frame.clone() }
  })
}
