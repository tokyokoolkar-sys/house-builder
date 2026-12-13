// The flat ring that turns the group (SPEC v8 Q13), in edit mode (SPEC v9 Q7) and the handle look: drawn
// over everything, the same thickness on screen from anywhere. It only draws; the gestures say when it is held.
// Given an axis, it lies across that axis instead, as a shape's pitch and roll rings do (SPEC v10 Q12).
import { Html } from '@react-three/drei'
import { Line } from '../lines/Line'
import { useMemo } from 'react'
import { Quaternion, Vector3 } from 'three'
import { labelStyle } from '../../features/walls/label'
import type { Point3 } from '../arrowMath'
import { handleColor, HANDLE_RIM_COLOR, HANDLE_RIM_OPACITY } from '../handleLook'
import type { Ring } from './math'

/** pixels, whatever the distance */
const WIDTH = 4
/** its dark rim, a wider line behind it */
const RIM_WIDTH = WIDTH + 3
const STEPS = 96
/** off the floor, so its far side is not lost in it where something else draws with depth */
const LIFT = 0.03
const UP = new Vector3(0, 1, 0)
const noRaycast = () => null

interface TurnRingProps {
  ring: Ring
  lit: boolean
  /** the turn while held, shown beside the ring */
  degrees: number | null
  /** the axis it turns about, when that is not straight up; it then stands at `ring.y` itself, not lifted off a floor */
  axis?: Point3
}

export function TurnRing({ ring, lit, degrees, axis }: TurnRingProps) {
  const { radius } = ring
  const points = useMemo(
    () =>
      Array.from({ length: STEPS + 1 }, (_, i) => {
        const a = (i / STEPS) * Math.PI * 2
        return [radius * Math.cos(a), 0, radius * Math.sin(a)] as [number, number, number]
      }),
    [radius],
  )
  // The flat ring lies across up; any other axis is reached from it by one turn.
  const turn = useMemo(
    () => new Quaternion().setFromUnitVectors(UP, axis ? new Vector3(axis.x, axis.y, axis.z).normalize() : UP),
    [axis],
  )
  return (
    <group position={[ring.centre.x, ring.y + (axis ? 0 : LIFT), ring.centre.z]} quaternion={turn}>
      <Line
        points={points}
        color={HANDLE_RIM_COLOR}
        lineWidth={RIM_WIDTH}
        transparent
        opacity={HANDLE_RIM_OPACITY}
        depthTest={false}
        depthWrite={false}
        renderOrder={9}
        raycast={noRaycast}
      />
      <Line
        points={points}
        color={handleColor(lit || degrees !== null)}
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
