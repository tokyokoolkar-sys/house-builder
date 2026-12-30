// v57: the wires of the tight street (StreetLayer's Wires), for their shaders to be made before that street first shows (bar/HandsAhead). No
// other street has a thing without a shadow on it, or a line.
import { useState } from 'react'
import { MeshStandardMaterial } from 'three'
import { wireGeometry } from './wires'

const DARK = new MeshStandardMaterial({ roughness: 0.88 })

export function WiresAhead() {
  const [{ cables, threads }] = useState(() => wireGeometry([{ side: 'top', facing: 0, poles: [{ x: 0, z: 0 }, { x: 10, z: 0 }] }]))
  return (
    <>
      <mesh material={DARK} geometry={cables} />
      <lineSegments material={DARK} geometry={threads} />
    </>
  )
}
