// v57: the browser makes the shader of a tool line when the first one is drawn, and that held up the picture for 40 to 65 ms: in
// the middle of the first pull of a wall's end, where the snap marker's line comes. So one line of each sort is drawn with the
// first pictures, which wait for shaders as it is, too thin to be seen; the browser keeps what it made.
import { useFrame } from '@react-three/fiber'
import { useRef, useState } from 'react'
import type { Group } from 'three'
import { Line } from './Line'

/** one picture draws them; another two, as the first may come before their code has loaded into the scene */
const PICTURES = 3
const POINTS: [number, number, number][] = [[0, 0, 0], [0, 0, 1]]
const noRaycast = () => null

export function LinesAhead() {
  const group = useRef<Group>(null)
  const drawn = useRef(0)
  const [done, setDone] = useState(false)
  useFrame(() => {
    if (!done && group.current?.children.length && ++drawn.current > PICTURES) setDone(true)
  })
  if (done) return null
  return (
    <group ref={group}>
      {[false, true].flatMap((dashed) =>
        [false, true].map((depthTest) => <Line key={`${dashed} ${depthTest}`} points={POINTS} lineWidth={0} dashed={dashed} depthTest={depthTest} frustumCulled={false} raycast={noRaycast} />),
      )}
    </group>
  )
}
