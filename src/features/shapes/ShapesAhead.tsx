// v57: the edges of a shape that cuts, for their shader to be made before the first one shows (bar/HandsAhead). All else of a shape wears a
// wall's finish or is a mark (finishes/FinishesAhead, scene/MarksAhead).
import { CUT_EDGES } from './cutLook'

export function ShapesAhead() {
  return (
    <lineSegments material={CUT_EDGES}>
      <boxGeometry />
    </lineSegments>
  )
}
