// The flat ring that turns the group (SPEC v8 Q13), in the handle look: drawn
// over everything, the same thickness on screen from anywhere. It only draws; the gestures say when it is held.
// Given an axis, it lies across that axis instead, as a shape's pitch and roll rings do (SPEC v10 Q12).
import { useThree } from '@react-three/fiber'
import { Line } from '../lines/Line'
import { useMemo, useState } from 'react'
import { Quaternion, Vector3, type Camera } from 'three'
import type { Point3 } from '../arrowMath'
import { handleColor, HANDLE_RIM } from '../handleLook'
import { HandleNumber } from '../HandleNumber'
import type { Ring } from './math'

/** pixels, whatever the distance */
const WIDTH = 4
/** v57: until it is pointed at, for one that stands round whatever is selected (SPEC v57 rule 17) */
const THIN_WIDTH = 1.5
/** its dark rim, a line this many times as wide behind it */
const RIM = 1.75
/** v57: and this much of it at least on either side: half a pixel of dark, as the thin one had, cannot be seen on a pale sky */
const LEAST_RIM = 1
const STEPS = 96
/** off the floor, so its far side is not lost in it where something else draws with depth */
const LIFT = 0.03
const UP = new Vector3(0, 1, 0)
/** v57: how far from the line the pointer still takes it: its number stands clear of that */
const RING_REACH_PX = 6
const TYPED_TURN = 0.1
const FULL_TURN = 360
const noRaycast = () => null

/** "35°", "22.5°" */
const angleText = (degrees: number) => `${Number(degrees.toFixed(1)) + 0}°`

/** v57 (SPEC v57 rule 14): what a ring's number says of a thing that has an angle of its own. */
export interface RingAngle {
  /** how it stands now, in degrees */
  now: number
  /** an angle as the thing stores it: from 0 to 360, or half a turn either way */
  stored: (degrees: number) => number
  /** turns it, by so many degrees, as the ring let go there does */
  onTurn: (degrees: number) => void
  /** what the angle is, where a thing has several rings */
  word?: string
}

interface TurnRingProps {
  ring: Ring
  lit: boolean
  /** the turn while held */
  degrees: number | null
  /** v57: left out for what has no angle of its own: its number tells the turn while it is held */
  angle?: RingAngle
  /** the axis it turns about, when that is not straight up; it then stands at `ring.y` itself, not lifted off a floor */
  axis?: Point3
  /** v57: thin until it is lit */
  thin?: boolean
}

/** The place on the ring nearest the lower edge of the screen, which is the one before the eye; `out` becomes the way there from its middle. */
function frontOf({ centre, y, radius }: Ring, normal: Vector3, camera: Camera, out: Vector3): Vector3 {
  out.setFromMatrixColumn(camera.matrixWorld, 2).sub(up.setFromMatrixColumn(camera.matrixWorld, 1))
  out.addScaledVector(normal, -out.dot(normal)).normalize()
  return front.copy(out).multiplyScalar(radius).add(up.set(centre.x, y, centre.z))
}
const front = new Vector3()
const up = new Vector3()

export function TurnRing({ ring, lit, degrees, angle, axis, thin = false }: TurnRingProps) {
  const { radius } = ring
  const get = useThree((s) => s.get)
  const [out] = useState(() => new Vector3(0, 0, 1))
  const across = useMemo(() => (axis ? new Vector3(axis.x, axis.y, axis.z).normalize() : UP), [axis])
  const width = thin && !lit && degrees === null ? THIN_WIDTH : WIDTH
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
    () => new Quaternion().setFromUnitVectors(UP, across),
    [across],
  )
  return (
    <group position={[ring.centre.x, ring.y + (axis ? 0 : LIFT), ring.centre.z]} quaternion={turn}>
      <Line
        {...HANDLE_RIM}
        points={points}
        lineWidth={Math.max(width * RIM, width + 2 * LEAST_RIM)}
        renderOrder={9}
        raycast={noRaycast}
      />
      <Line
        points={points}
        color={handleColor(lit || degrees !== null)}
        lineWidth={width}
        transparent
        depthTest={false}
        depthWrite={false}
        renderOrder={10}
        raycast={noRaycast}
      />
      <HandleNumber
        name="ring"
        word={angle?.word ?? 'Turn'}
        named={angle?.word !== undefined}
        at={() => frontOf(ring, across, get().camera, out)}
        out={out}
        reachPx={RING_REACH_PX}
        value={() => (angle ? angle.stored(angle.now + (degrees ?? 0)) : degrees)}
        rule={{ min: -FULL_TURN, max: FULL_TURN, step: TYPED_TURN }}
        format={angleText}
        pointed={lit}
        held={degrees !== null}
        onType={angle && ((asked) => angle.onTurn(asked - angle.now))}
      />
    </group>
  )
}
