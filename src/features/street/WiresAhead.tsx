// v57: the wires of the tight street (StreetLayer's Wires), for their shaders to be made before that street first shows (bar/HandsAhead). No
// other street has a thing without a shadow on it, or a line.
import { MeshStandardMaterial } from 'three'

const DARK = new MeshStandardMaterial({ roughness: 0.88 })

export function WiresAhead() {
  return (
    <>
      <mesh material={DARK}>
        <boxGeometry />
      </mesh>
      <lineSegments material={DARK}>
        <boxGeometry />
      </lineSegments>
    </>
  )
}
