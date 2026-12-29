// v57 (SPEC v57 rules 13 and 22): the street in the hand and the street that is held, on the ground beside the lot.
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { DoubleSide } from 'three'
import { COLOR_POP } from '../../core/constants'
import { lotOf } from '../../core/lot'
import { clickSlop, fromFinger, tapAllowed } from '../../core/pointer'
import { useHouse } from '../../core/store'
import type { StreetSide, Vec2 } from '../../core/types'
import { useGroundPointer } from '../../scene/groundPointer'
import { Line } from '../../scene/lines/Line'
import { streetInHand, useGarden } from './gardenHand'
import { groundOff } from './groundOff'
import { streetUnder, takeStreet, useHeldStreet } from './heldStreet'
import { roadAt } from './street'
import { putStreet } from './streetEdit'
import { sideAt, useStreetHand, useTakesAway } from './streetHand'

/** over the sidewalks, which stand highest of a street */
const LIFT = 0.03
const FILL = 0.45
/** the same where no street makes any ground yet: the sky behind it is so bright that less would not show */
const FILL_ON_SKY = 0.9
const noRaycast = () => null

/** The ground a street takes on this side: filled where one is put there, its edge alone where one is taken away or held. */
function Side({ side, filled }: { side: StreetSide; filled: boolean }) {
  const lot = useHouse((s) => lotOf(s.doc))
  const ground = useHouse((s) => s.doc.site.context !== undefined)
  const { minX, maxX, minZ, maxZ } = useMemo(() => roadAt(lot, side), [lot, side])
  const edge: [number, number, number][] = [[minX, LIFT, minZ], [maxX, LIFT, minZ], [maxX, LIFT, maxZ], [minX, LIFT, maxZ], [minX, LIFT, minZ]]
  return (
    <>
      {filled ? (
        <mesh position={[(minX + maxX) / 2, LIFT, (minZ + maxZ) / 2]} rotation-x={-Math.PI / 2} raycast={noRaycast} renderOrder={1}>
          <planeGeometry args={[maxX - minX, maxZ - minZ]} />
          <meshBasicMaterial color={COLOR_POP} transparent opacity={ground ? FILL : FILL_ON_SKY} depthWrite={false} side={DoubleSide} />
        </mesh>
      ) : null}
      <Line points={edge} color={COLOR_POP} lineWidth={3} raycast={noRaycast} />
    </>
  )
}

const light = (side: StreetSide | null) => {
  if (useStreetHand.getState().side !== side) useStreetHand.setState({ side })
}

/** Mounted only while a street is in the hand. */
export function StreetTool() {
  const side = useStreetHand((s) => s.side)
  useGarden((s) => s.look)
  const takesAway = useTakesAway(streetInHand())
  /** the one just clicked, dark until the pointer has left it: lit, it would say what the next click does as if it had not been one */
  const clicked = useRef<StreetSide | null>(null)
  /** where a finger is down: it points at nothing once it is lifted */
  const finger = useRef<Vec2 | null>(null)
  const byFinger = useRef(false)
  useEffect(() => () => light(null), [])

  const pointer = useGroundPointer(0, {
    elsewhere: groundOff,
    onDown: (point, event) => void ((byFinger.current = fromFinger(event)), (finger.current = point)),
    onMove: (point, event) => {
      if (!fromFinger(event)) byFinger.current = false
      else if (finger.current) finger.current = point
    },
    onUp: () => void (finger.current = null),
    onClick: (point, event) => {
      // v20 rule 2: a touch a second finger joined was the camera's.
      if (event.delta > clickSlop() || !tapAllowed(event)) return
      const at = sideAt(lotOf(useHouse.getState().doc), point)
      putStreet(at, streetInHand())
      clicked.current = at
    },
  })
  // Read by the frame, for the pointer leaves the picture without a move.
  useFrame(() => {
    const point = byFinger.current ? finger.current : pointer.current
    const at = point ? sideAt(lotOf(useHouse.getState().doc), point) : null
    if (at !== clicked.current) clicked.current = null
    light(at === clicked.current ? null : at)
  })
  return side ? <Side side={side} filled={!takesAway} /> : null
}

/** Mounted with an empty hand, while the lot has a street: a click on it holds it. */
export function StreetClicks() {
  const held = useHeldStreet((s) => s.side)
  useGroundPointer(0, {
    elsewhere: groundOff,
    onClick: (point, event) => {
      const side = event.delta <= clickSlop() && tapAllowed(event) ? streetUnder(point) : undefined
      if (side) takeStreet(side)
    },
  })
  return held ? <Side side={held} filled={false} /> : null
}
