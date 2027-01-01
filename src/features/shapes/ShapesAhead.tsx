// v57 (SPEC v57 rule 56): a shape that adds and one that cuts, in the hand and as they stand, for their shaders to be made before the
// first one shows (bar/HandsAhead).
import { useState } from 'react'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { WAITS_WHOLE } from '../../scene/group/heldLook'
import { WornBoth } from '../finishes/FinishesAhead'
import { CUT_BODY, CUT_EDGES, CUT_WAITS } from './cutLook'
import { usedOf } from './shapeHand'
import { useShapeTool } from './shapeToolStore'
import { PRESET_MODES } from './wallSnap'

const FLAT = new Float32Array(9)
const Points = () => (
  <bufferGeometry>
    <bufferAttribute attach="attributes-position" args={[FLAT, 3]} />
  </bufferGeometry>
)

/** The dark of its hole in the hand, its body once it stands, and its edges. */
export function CutAhead() {
  return (
    <>
      <mesh material={CUT_WAITS}><Points /></mesh>
      <mesh material={CUT_BODY}><boxGeometry /></mesh>
      <lineSegments material={CUT_EDGES}><Points /></lineSegments>
    </>
  )
}

/** The shape in the hand: with the finish the next of it gets, or as a cut; what a knife has drawn becomes the one or the other. */
export function ShapeAhead() {
  const [doc] = useState(emptyDoc)
  const { kind, preset, mode } = useShapeTool()
  const sort = preset ?? kind
  const knife = sort === 'knife'
  const makes = preset ? PRESET_MODES[preset] : mode
  return (
    <>
      {knife || makes === 'solid' ? <WornBoth family="wall" finish={(knife ? undefined : usedOf(doc, sort).finish) ?? DEFAULT_FINISH.wall()} waits={WAITS_WHOLE} /> : null}
      {knife || makes === 'cut' ? <CutAhead /> : null}
    </>
  )
}
