// The flat ring that turns the group (SPEC v8 Q13), in the arrow style: drawn over everything, the
// same thickness on screen from anywhere. It only draws; the gestures say when it is held.
import { Html, Line } from '@react-three/drei'
import { useMemo } from 'react'
import { Color } from 'three'
import { COLOR_POP } from '../../core/constants'
import { labelStyle } from '../../features/walls/label'
import type { Ring } from './math'

/** pixels, whatever the distance */
const WIDTH = 4
const STEPS = 96
/** off the floor, so its far side is not lost in it where something else draws with depth */
const LIFT = 0.03
const LIGHT = `#${new Color(COLOR_POP).lerp(new Color('#ffffff'), 0.45).getHexString()}`
const noRaycast = () => null

interface TurnRingProps {
  ring: Ring
  lit: boolean
  /** the turn while held, shown beside the ring */
  degrees: number | null
}

export function TurnRing({ ring, lit, degrees }: TurnRingProps) {
  const { radius } = ring
  const points = useMemo(
    () =>
      Array.from({ length: STEPS + 1 }, (_, i) => {
        const a = (i / STEPS) * Math.PI * 2
        return [radius * Math.cos(a), 0, radius * Math.sin(a)] as [number, number, number]
      }),
    [radius],
  )
  return (
    <group position={[ring.centre.x, ring.y + LIFT, ring.centre.z]}>
      <Line
        points={points}
        color={lit || degrees !== null ? LIGHT : COLOR_POP}
        lineWidth={WIDTH}
        transparent
        depthTest={false}
        depthWrite={false}
        renderOrder={10}
        raycast={noRaycast}
      />
      {degrees !== null ? (
        // zIndexRange keeps the label under the HUD.
        <Html position={[0, 0, radius]} center zIndexRange={[0, 0]} style={labelStyle}>
          {`${degrees}°`}
        </Html>
      ) : null}
    </group>
  )
}
