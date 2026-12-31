// v57 (SPEC v57 rule 56): what Paint lays over a surface, worked out from its points alone, and the finish it leaves there, for their
// shaders to be made before they first show (bar/HandsAhead).
import { Worn } from '../finishes/FinishesAhead'
import { useBrush } from './brushStore'
import { hoverFill, strokeFill } from './paintFill'

const FLAT = new Float32Array(9)

export function PaintAhead() {
  return [hoverFill, strokeFill].map((material) => (
    <mesh key={material.uuid} material={material}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[FLAT, 3]} />
      </bufferGeometry>
    </mesh>
  ))
}

/** With what the brush has on it; "Colour only" leaves each part the finish it has. */
export function BrushAhead() {
  const { family, kind, color, colourOnly } = useBrush()
  return (
    <>
      <PaintAhead />
      {colourOnly ? null : <Worn family={family} finish={{ kind, color }} stands />}
    </>
  )
}
