// A handle pulled about on the plan rather than along a line (SPEC v55 rules 26 and 28): a stair's bend, and the swing of its
// first flight. It reads the pointer on the level plane through itself. Pressed, held and let go as an arrow is.
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useRef, useState } from 'react'
import { Plane, Vector3, type Group, type Mesh } from 'three'
import type { Vec2 } from '../core/types'
import { ARROW_PX } from './ArrowHandle'
import type { Point3 } from './arrowMath'
import { useInCrowd, type HandleCrowd } from './handleCrowd'
import { handleColor, pixelsPerMetre } from './handleLook'
import { HandleNumber } from './HandleNumber'
import { HandleCatch, HandleDrawing, type HandlePiece } from './HandleParts'
import { useHandleSession } from './handleSession'
import { shownPlace } from './shownPlace'

const HALF = Math.PI / 2
const sides = [1, -1]
/** A cube with an arrow out of either side that bends round to point along the climb, which is +x; right of it is +z. */
const BEND: HandlePiece[] = [
  { solid: 'box', size: [0.34, 0.3, 0.34], at: [0, 0, 0] },
  ...sides.flatMap((side): HandlePiece[] => [
    { solid: 'box', size: [0.12, 0.12, 0.28], at: [0, 0, side * 0.3] },
    { solid: 'box', size: [0.24, 0.12, 0.12], at: [0.06, 0, side * 0.44] },
    { solid: 'cone', radius: 0.15, length: 0.24, at: [0.28, 0, side * 0.44], turn: [0, 0, -HALF] },
  ]),
]
/** An arrow lying in a bow round the foot, a head at both ends: `SWEEP` of a ring, open towards +x. */
const RING = 0.44
const SWEEP = Math.PI * 0.85
const FROM = Math.PI - SWEEP / 2
const swingHead = (angle: number, turn: number): HandlePiece => ({ solid: 'cone', radius: 0.17, length: 0.28, at: [RING * Math.cos(angle), 0, RING * Math.sin(angle)], turn: [HALF, 0, turn] })
const SWING: HandlePiece[] = [
  { solid: 'arc', radius: RING, tube: 0.07, sweep: SWEEP, at: [0, 0, 0], turn: [HALF, 0, FROM] },
  swingHead(FROM + SWEEP, FROM + SWEEP),
  swingHead(FROM, FROM + Math.PI),
]
const DRAWINGS = { bend: BEND, swing: SWING }

const UP = { x: 0, y: 1, z: 0 }
const seen = new Vector3()
const hit = new Vector3()

/** Where the pointer's ray crosses a level plane; null where it runs along it or away from it. */
function onPlane(plane: Plane, event: ThreeEvent<PointerEvent>): Vec2 | null {
  return event.ray.intersectPlane(plane, hit) ? { x: hit.x, z: hit.z } : null
}

interface PlanHandleProps {
  /** names it among the object's; the hit mesh is named `arrow:${name}` */
  name: string
  shape: 'bend' | 'swing'
  /** where it stands, in world metres; it may go with the pointer while held */
  at: Point3
  /** the way the climb goes there on the plan, a unit step */
  along: Vec2
  /** how far back from `at`, against the climb, it is drawn and caught, in pixels on screen */
  gapPx?: number
  /** how wide the area that catches the pointer is, in the handle's own units (1 = ARROW_PX) */
  catchSize: number
  crowd: HandleCrowd
  rank: number
  /** what stands beside it while held: it has no size */
  says: string | null
  /** every move while held: how far the pointer is from where it was pressed, on the plan */
  onPull: (by: Vec2) => void
  /** the end: `kept` on a release, false when the pull was abandoned */
  onEnd: (kept: boolean) => void
  /** the undo step's name, for screen readers */
  label: string
}

export function PlanHandle({ name, shape, at, along, gapPx = 0, catchSize, crowd, rank, says, onPull, onEnd, label }: PlanHandleProps) {
  const group = useRef<Group>(null)
  const box = useRef<Mesh>(null)
  const [hovered, setHovered] = useState(false)
  const [held, setHeld] = useState(false)
  useInCrowd(crowd, rank, group, box, held)

  useFrame(({ camera, size }) => {
    const handle = group.current
    if (!handle) return
    const depth = -seen.copy(handle.position).applyMatrix4(camera.matrixWorldInverse).z
    handle.scale.setScalar(ARROW_PX / pixelsPerMetre(camera, size.height, depth))
  })

  const events = useHandleSession<{ plane: Plane; from: Vec2 }>({
    begin: (event) => {
      const plane = new Plane(new Vector3(0, 1, 0), -at.y)
      const from = onPlane(plane, event)
      if (from) setHeld(true)
      return from && { plane, from }
    },
    move: ({ plane, from }, event) => {
      const now = onPlane(plane, event)
      if (now) onPull({ x: now.x - from.x, z: now.z - from.z })
    },
    end: (_, kept) => {
      setHeld(false)
      onEnd(kept)
    },
  })

  return (
    <group ref={group} position={[at.x, at.y, at.z]} rotation-y={Math.atan2(-along.z, along.x)} renderOrder={10}>
      <group position-x={-gapPx / ARROW_PX} renderOrder={10}>
        <HandleDrawing pieces={DRAWINGS[shape]} color={handleColor(hovered || held)} />
        <HandleCatch ref={box} name={name} label={label} height={0} size={[catchSize, catchSize, catchSize]} events={events} onHover={setHovered} />
        <HandleNumber name={name} word={label} at={() => shownPlace(box.current)} out={UP} value={() => null} text={() => (held ? says : null)} held={held} />
      </group>
    </group>
  )
}
