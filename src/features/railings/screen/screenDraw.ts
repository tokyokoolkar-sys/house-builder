// v36 (SPEC v36 rule 14): where a screen's segment draws its stretch of the face. Face-local x along the unfolded line,
// y up from the railing's foot, z out of the face → the level's space: the segment's own frame at its start, moved back
// by its start along the line (s0) and by half the cell's depth, so the cells stand centred on the line.
import { Matrix4, Vector3 } from 'three'
import { segmentOut, type ScreenSegment } from './screenFace'

/** A segment's frame for PatternFace: right-handed (along, up, out), never mirrored, so both faces read alike. */
export function segmentMatrix(segment: ScreenSegment, base: number, depth: number): Matrix4 {
  const [ox, oz] = segmentOut(segment)
  return new Matrix4()
    .makeBasis(new Vector3(segment.ux, 0, segment.uz), new Vector3(0, 1, 0), new Vector3(ox, 0, oz))
    .setPosition(segment.a.x, base, segment.a.z)
    .multiply(new Matrix4().makeTranslation(-segment.s0, 0, -depth / 2))
}
