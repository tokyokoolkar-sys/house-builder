// One arrow on the selected object (SPEC v7 Q1, Q5, Q6): drag it along its line to change one value.
// A preview while held, one commit on release, nothing on Escape, a lost pointer or an unmount.
import { Html } from '@react-three/drei'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Group, Matrix4, Mesh, Quaternion, Shape, Vector2, Vector3, type Intersection, type Raycaster } from 'three'
import { useHouse } from '../core/store'
import { useToolKey } from '../core/toolKeys'
import type { HouseDoc } from '../core/types'
import { useUI } from '../core/ui'
import { labelStyle } from '../features/walls/label'
import { alongLine, snapValue, type Point3, type ValueRule } from './arrowMath'
import { handleColor, HANDLE_RIM_COLOR, HANDLE_RIM_OPACITY, pixelsPerMetre } from './handleLook'
import { clickSlop } from '../core/pointer'

/** how long an arrow is on screen, whatever the distance */
export const ARROW_PX = 40
/** how far clear of their object a roof's, a floor's and a void's handles start, on screen (gapPx) */
export const HANDLE_GAP_PX = 14
/** the arrow in its own units (1 long: the two lengths add up to it), pointing up +y from its tail at the origin */
const SHAFT_LENGTH = 0.58
const SHAFT_RADIUS = 0.11
const HEAD_LENGTH = 0.42
const HEAD_RADIUS = 0.28
/** how far the dark rim stands out around the arrow, in its own units */
const RIM = 0.06
/**
 * The wedge (SPEC v9 Q11), in the same units: a prism with a triangular end, its base across the tail at the
 * origin and its tip WEDGE_LENGTH up +y, 0.7 of the arrow's length, so that it keeps clear of the side arrow on
 * a short edge. It is as broad and as thick as it needs to be to read as a block, not a sliver, from the usual
 * camera angle (about a third of a turn above the ground).
 * The rim is the same prism grown by RIM all round.
 */
const WEDGE_LENGTH = 0.7
const WEDGE_WIDTH = 0.7
const WEDGE_THICKNESS = 0.3
const WEDGE_OUTLINE = new Shape([new Vector2(-WEDGE_WIDTH / 2, 0), new Vector2(WEDGE_WIDTH / 2, 0), new Vector2(0, WEDGE_LENGTH)])
const WEDGE_SOLID = { depth: WEDGE_THICKNESS, bevelEnabled: false }
const WEDGE_RIM = { depth: WEDGE_THICKNESS, bevelEnabled: true, bevelSize: RIM, bevelThickness: RIM, bevelSegments: 1 }
/** the invisible box that takes the pointer: wider than the drawing (1.4 heads across), so a thin arrow is easy to grab */
const HIT_WIDTH = 0.8
/**
 * v49 (round 3 Q5): the ball, a roof slope's pitch handle, in the same units: centred on `at` (it sits on the slope, not
 * out from it), as wide as an arrow's head, and grabbed by a box a little larger.
 */
const BALL_RADIUS = 0.28
const BALL_HIT = 0.8
/** at most this many steps are tried between the last value allowed and a refused one */
const MAX_WALK = 400

const UP = new Vector3(0, 1, 0)
const FORWARD = new Vector3(0, 0, 1)
const seen = new Vector3()
const centre = new Vector3()

/**
 * The turn that points a wedge's tip along `unit` and its thin side as near straight up as that allows, so a
 * wedge pointing out along the ground lies flat and shows its face from above. An arrow is round, so any turn
 * that points it will do; a wedge is not.
 */
function lyingTurn(unit: Vector3): Quaternion {
  // Straight up or down has no flat side to speak of: any ground direction will do for it.
  const reference = Math.abs(unit.y) > 0.999 ? FORWARD : UP
  const thin = reference.clone().addScaledVector(unit, -reference.dot(unit)).normalize()
  const side = new Vector3().crossVectors(unit, thin)
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(side, unit, thin))
}

/** Handles are drawn over everything, so they are picked before everything; among them the nearest centre wins. */
function raycastFirst(this: Mesh, raycaster: Raycaster, intersects: Intersection[]): void {
  const own: Intersection[] = []
  Mesh.prototype.raycast.call(this, raycaster, own)
  if (!own.length) return
  const miss = raycaster.ray.distanceToPoint(this.getWorldPosition(centre))
  intersects.push({ ...own[0], distance: miss / 1000 })
}

export interface ArrowHandleProps {
  /** names the arrow among the object's, e.g. "height" or "side:2"; the hit mesh is named `arrow:${name}` */
  name: string
  /** what it looks like: the arrow, a wedge (a prism with a triangular end) for an overhang, or a ball centred on `at`. All drag alike */
  shape?: 'arrow' | 'wedge' | 'ball'
  /** where the arrow's tail sits, in world metres */
  at: Point3
  /** the way it points (any length; made unit here). Dragging this way makes the value larger */
  direction: Point3
  /**
   * How far out along `direction` from `at` the handle is drawn and grabbed, in pixels on screen as its length is,
   * so that it stands clear of the edge it belongs to. The drag still reads the pointer along the same line. Left
   * out: 0, the handle starts at `at`.
   */
  gapPx?: number
  /** the value now, which a drag starts from */
  value: number
  /** range and snapping steps */
  rule: ValueRule
  /**
   * The value a drag asks for once the pointer has travelled `along` metres down the arrow's line
   * from where it was pressed. Left out: `start + along`, for a value measured in metres along it.
   */
  valueAt?: (along: number, start: number) => number
  /** how the value reads in the label beside the arrow while held, e.g. "3.2 m" */
  format: (value: number) => string
  /**
   * Every new value while held, for the preview. Return a message to refuse it: the drag then stays
   * at the last value accepted, and the message is shown as a toast once per drag.
   */
  onDrag: (value: number) => string | null | void
  /** On release: the last accepted value, or null when nothing changed or the drag was abandoned. */
  onEnd: (value: number | null) => void
  /** the undo step's name, for screen readers: "Change wall height" */
  label: string
}

interface Session {
  end: (commit: boolean) => void
  from: { x: number; y: number }
  moved: boolean
  /** the house the drag began on: if it changes (an undo, say), the drag no longer means what it did */
  doc: HouseDoc
  /** the line as it was when pressed: the object may move under the arrow while it is dragged */
  line: { at: Point3; direction: Point3 }
  /** where along that line the press was */
  pressed: number
  start: number
  accepted: number
  toasted: boolean
}

export function ArrowHandle(props: ArrowHandleProps) {
  const { name, shape = 'arrow', at, direction, gapPx = 0, value, format, label } = props
  const group = useRef<Group>(null)
  const session = useRef<Session | null>(null)
  const [hovered, setHovered] = useState(false)
  const [held, setHeld] = useState<number | null>(null)
  // The latest callbacks, for a session that outlives the render that started it.
  const latest = useRef(props)
  useLayoutEffect(() => {
    latest.current = props
  })

  const unit = useMemo(() => new Vector3(direction.x, direction.y, direction.z).normalize(), [direction.x, direction.y, direction.z])
  const turn = useMemo(() => (shape === 'wedge' ? lyingTurn(unit) : new Quaternion().setFromUnitVectors(UP, unit)), [shape, unit])
  // How far along its direction the shape reaches, in its own units: what the pointer box covers.
  const reach = shape === 'wedge' ? WEDGE_LENGTH : 1

  useFrame(({ camera, size }) => {
    const arrow = group.current
    if (!arrow) return
    const depth = -seen.copy(arrow.position).applyMatrix4(camera.matrixWorldInverse).z
    const metre = pixelsPerMetre(camera, size.height, depth)
    arrow.scale.setScalar(ARROW_PX / metre)
  })

  // Unmounting (deselect, tool switch, the object gone) abandons a drag.
  useEffect(() => () => session.current?.end(false), [])
  useToolKey('Escape', () => {
    if (!session.current) return false
    session.current.end(false)
    return true
  })

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    // The other buttons belong to the camera.
    if (event.button !== 0) return
    event.stopPropagation()
    session.current?.end(false)
    const line = { at: { ...at }, direction: { x: unit.x, y: unit.y, z: unit.z } }
    const pressed = alongLine(event.ray.origin, event.ray.direction, line.at, line.direction)
    if (pressed === null) return
    const target = event.target as Element
    target.setPointerCapture(event.pointerId)

    const end = (commit: boolean) => {
      const current = session.current
      if (!current) return
      session.current = null
      window.removeEventListener('pointerup', released)
      window.removeEventListener('pointercancel', cancelled)
      if (target.hasPointerCapture?.(event.pointerId)) target.releasePointerCapture(event.pointerId)
      setHeld(null)
      const kept = commit && useHouse.getState().doc === current.doc
      latest.current.onEnd(kept && current.accepted !== current.start ? current.accepted : null)
    }
    // On the window, so a release anywhere ends the drag, even above the horizon.
    const released = (up: PointerEvent) => {
      if (up.button === 0) end(true)
    }
    const cancelled = () => end(false)
    window.addEventListener('pointerup', released)
    window.addEventListener('pointercancel', cancelled)
    session.current = { end, from: { x: event.clientX, y: event.clientY }, moved: false, doc: useHouse.getState().doc, line, pressed, start: value, accepted: value, toasted: false }
  }

  const onPointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    const current = session.current
    if (!current) return
    // The button is no longer down, so the release went unseen: abandon, commit nothing.
    if (!(event.buttons & 1)) return current.end(false)
    // Undone, loaded or changed some other way mid-drag: the value it began from may not be there any more.
    if (useHouse.getState().doc !== current.doc) return current.end(false)
    current.moved ||= Math.hypot(event.clientX - current.from.x, event.clientY - current.from.y) > clickSlop()
    if (!current.moved) return
    const t = alongLine(event.ray.origin, event.ray.direction, current.line.at, current.line.direction)
    if (t === null) return
    const along = t - current.pressed
    const { rule: currentRule, valueAt: currentValueAt, onDrag: currentOnDrag } = latest.current
    const raw = currentValueAt ? currentValueAt(along, current.start) : current.start + along
    const next = snapValue(raw, currentRule, event.shiftKey)
    if (next === current.accepted) return setHeld(next)
    const refusal = currentOnDrag(next)
    if (!refusal) {
      current.accepted = next
      return setHeld(next)
    }
    if (!current.toasted) useUI.getState().toast(refusal)
    current.toasted = true
    // A fast pointer can jump past the limit: walk up to it a step at a time, so the drag
    // stops at the last value allowed, not wherever the pointer last happened to be.
    const by = (event.shiftKey ? currentRule.fineStep : currentRule.step) * Math.sign(next - current.accepted)
    for (let i = 0; i < MAX_WALK; i++) {
      const toward = snapValue(current.accepted + by, currentRule, event.shiftKey)
      if (toward === current.accepted || Math.sign(next - toward) === -Math.sign(by)) break
      if (currentOnDrag(toward)) break
      current.accepted = toward
    }
    // The last call may have been refused: show the value that stands.
    currentOnDrag(current.accepted)
    setHeld(current.accepted)
  }

  const color = handleColor(hovered || held !== null)
  return (
    <group ref={group} position={[at.x, at.y, at.z]} quaternion={turn} renderOrder={10}>
      {/* The gap, in the handle's own units, so that the frame loop's scale keeps it gapPx on screen; a group sets its parts' draw order, so this one keeps the handle's. */}
      <group position-y={gapPx / ARROW_PX} renderOrder={10}>
        {shape === 'ball' ? (
          <>
            {/* The rim first, as the arrow's is: a larger dark ball behind, so a white ball reads on pale plaster. */}
            <mesh renderOrder={10} raycast={() => null}>
              <sphereGeometry args={[BALL_RADIUS + RIM, 20, 14]} />
              <meshBasicMaterial color={HANDLE_RIM_COLOR} transparent opacity={HANDLE_RIM_OPACITY} depthTest={false} depthWrite={false} />
            </mesh>
            <mesh renderOrder={11} raycast={() => null}>
              <sphereGeometry args={[BALL_RADIUS, 20, 14]} />
              <meshBasicMaterial color={color} transparent depthTest={false} depthWrite={false} />
            </mesh>
          </>
        ) : shape === 'wedge' ? (
          <>
            {/* The rim first, as the arrow's is: a larger dark prism, so a white wedge reads on pale plaster. */}
            <mesh position-z={-WEDGE_THICKNESS / 2} renderOrder={10} raycast={() => null}>
              <extrudeGeometry args={[WEDGE_OUTLINE, WEDGE_RIM]} />
              <meshBasicMaterial color={HANDLE_RIM_COLOR} transparent opacity={HANDLE_RIM_OPACITY} depthTest={false} depthWrite={false} />
            </mesh>
            <mesh position-z={-WEDGE_THICKNESS / 2} renderOrder={11} raycast={() => null}>
              <extrudeGeometry args={[WEDGE_OUTLINE, WEDGE_SOLID]} />
              <meshBasicMaterial color={color} transparent depthTest={false} depthWrite={false} />
            </mesh>
          </>
        ) : (
          <>
            {/* The rim: the same arrow a little larger and dark, drawn first, so a white arrow reads on pale plaster. */}
            <mesh position-y={SHAFT_LENGTH / 2} renderOrder={10} raycast={() => null}>
              <cylinderGeometry args={[SHAFT_RADIUS + RIM, SHAFT_RADIUS + RIM, SHAFT_LENGTH, 12]} />
              <meshBasicMaterial color={HANDLE_RIM_COLOR} transparent opacity={HANDLE_RIM_OPACITY} depthTest={false} depthWrite={false} />
            </mesh>
            <mesh position-y={SHAFT_LENGTH + HEAD_LENGTH / 2} renderOrder={10} raycast={() => null}>
              <coneGeometry args={[HEAD_RADIUS + RIM * 1.5, HEAD_LENGTH + RIM * 2.5, 16]} />
              <meshBasicMaterial color={HANDLE_RIM_COLOR} transparent opacity={HANDLE_RIM_OPACITY} depthTest={false} depthWrite={false} />
            </mesh>
            <mesh position-y={SHAFT_LENGTH / 2} renderOrder={11} raycast={() => null}>
              <cylinderGeometry args={[SHAFT_RADIUS, SHAFT_RADIUS, SHAFT_LENGTH, 12]} />
              <meshBasicMaterial color={color} transparent depthTest={false} depthWrite={false} />
            </mesh>
            <mesh position-y={SHAFT_LENGTH + HEAD_LENGTH / 2} renderOrder={11} raycast={() => null}>
              <coneGeometry args={[HEAD_RADIUS, HEAD_LENGTH, 16]} />
              <meshBasicMaterial color={color} transparent depthTest={false} depthWrite={false} />
            </mesh>
          </>
        )}
        <mesh
          name={`arrow:${name}`}
          position-y={shape === 'ball' ? 0 : reach / 2}
          raycast={raycastFirst}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerOver={(event) => {
            event.stopPropagation()
            setHovered(true)
          }}
          onPointerOut={() => setHovered(false)}
          // The release is the arrow's too: the ground behind must not hear it.
          onPointerUp={(event) => event.stopPropagation()}
          // Otherwise the ground behind hears the click and drops the selection.
          onClick={(event) => event.stopPropagation()}
          userData={{ label }}
        >
          <boxGeometry args={shape === 'ball' ? [BALL_HIT, BALL_HIT, BALL_HIT] : [HIT_WIDTH, reach, HIT_WIDTH]} />
          <meshBasicMaterial transparent opacity={0} depthTest={false} depthWrite={false} />
        </mesh>
        {held !== null ? (
          // zIndexRange keeps the label under the HUD.
          <Html position={[0, 1.4, 0]} center zIndexRange={[0, 0]} style={labelStyle}>
            {format(held)}
          </Html>
        ) : null}
      </group>
    </group>
  )
}
