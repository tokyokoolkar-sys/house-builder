// v57: what Paint lays over a surface, worked out from its points alone, for its shader to be made before it first shows (bar/HandsAhead).
import { hoverFill } from './paintFill'

const FLAT = new Float32Array(9)

export function PaintAhead() {
  return (
    <mesh material={hoverFill}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[FLAT, 3]} />
      </bufferGeometry>
    </mesh>
  )
}
