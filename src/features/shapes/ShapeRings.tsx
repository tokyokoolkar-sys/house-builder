// The selected shape's rings, in edit mode all of them (SPEC v10 Q12) and without it the flat one (SPEC v57 rule 17): drag one
// round to turn the shape about that ring's axis, in 15° steps (Shift, v56 or Alt: 0.1°). The shape shows the turn through the shape drag store and the release commits it,
// "Turn shape"; Escape, a lost pointer or a house changed since the press give it up. Each ring is drawn by the
// group's TurnRing laid across its axis, and taken hold of within a few pixels of it on screen, as the group's is.
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Matrix4, Plane, Ray, Vector3, type Camera, type Intersection, type Mesh, type Raycaster } from 'three'
import { useLevelPlace } from '../../core/levels'
import { fineHeld } from '../../core/noSnap'
import { useHouse } from '../../core/store'
import { addHeld } from '../../core/stickyKeys'
import { useToolKey } from '../../core/toolKeys'
import type { FreeShape, HouseDoc } from '../../core/types'
import { isAway, turnDegrees } from '../../scene/group/math'
import { TurnRing } from '../../scene/group/TurnRing'
import { keepClick } from '../../scene/handleSession'
import { SHAPE_RING } from '../../scene/isHandle'
import { shapeLocalBounds, shapePose } from './geometry'
import { angleOnRing, lyingAxis, ringBasis, ringPoint, shapeRings, turnedShape, wrapAngle, type ShapeRing, type TurnAxis } from './rings'
import { endShapeDrag, previewShape, useShapeDrag } from './shapeDrag'
import { clickSlop, touchScale } from '../../core/pointer'

/** how near the pointer has to be to a ring to take hold of it, as for the group's ring */
const RING_REACH_PX = 8
/** v57: and to the flat one while it stands round the arrows, as to the group's */
const QUIET_REACH_PX = 6
/** the ring is measured on screen as this many straight pieces */
const RING_STEPS = 64
/**
 * Seen this edge-on or more (the cosine between the view and the ring's axis), a ring is close to a line on screen
 * and the pointer's point on its plane runs off to the horizon: it then turns by the pointer's travel along it.
 */
const EDGE_ON = 0.25
/** radians, to measure the ring's direction on screen where it was taken */
const TANGENT_STEP = 0.01
/** v57: behind every arrow the pointer is on, whose own distance is a thousandth of its miss in metres; still a handle's (isHandle) */
const BEHIND_ARROWS = 0.01
/** what the far half of a ring is marked down by, in pixels: seen edge-on it lies over the near half, which is meant */
const FAR_HALF_PX = 1
/** where the ring runs at the eye there is no telling which way the pointer means: no hold under this, in pixels a radian */
const MIN_TANGENT_PX = 2

/** v57: which ring a number is at, where a shape has all of them */
const WORDS: Record<TurnAxis, string> = { yaw: 'Turn', pitch: 'Lean', roll: 'Roll' }
/** without the noise of having been kept in radians */
const inDegrees = (radians: number) => Number(((radians * 180) / Math.PI).toFixed(6)) + 0
const inRadians = (degrees: number) => (degrees * Math.PI) / 180
const storedDegrees = (degrees: number) => inDegrees(wrapAngle(inRadians(degrees)))

interface Pixel {
  x: number
  y: number
}

const seen = new Vector3()

/** Where a world point shows on the canvas, in pixels; null behind the camera. */
function onScreen(point: Vector3, camera: Camera, { width, height }: { width: number; height: number }): Pixel | null {
  if (seen.copy(point).applyMatrix4(camera.matrixWorldInverse).z >= 0) return null
  seen.copy(point).project(camera)
  return { x: ((seen.x + 1) / 2) * width, y: ((1 - seen.y) / 2) * height }
}

/** The angle round the ring whose point shows nearest `at`, and how many pixels away; null when none of it shows. */
function nearestOnScreen(ring: ShapeRing, basis: ReturnType<typeof ringBasis>, camera: Camera, size: { width: number; height: number }, at: Pixel) {
  const step = (Math.PI * 2) / RING_STEPS
  const toCentre = camera.position.distanceTo(ring.centre as Vector3)
  let best: { t: number; pixels: number; rank: number } | null = null
  let previous: Pixel | null = null
  for (let i = 0; i <= RING_STEPS; i++) {
    const point = onScreen(ringPoint(ring, basis, i * step), camera, size)
    if (point && previous) {
      const [dx, dy] = [point.x - previous.x, point.y - previous.y]
      const length = dx * dx + dy * dy
      const s = length === 0 ? 0 : Math.min(1, Math.max(0, ((at.x - previous.x) * dx + (at.y - previous.y) * dy) / length))
      const pixels = Math.hypot(at.x - previous.x - s * dx, at.y - previous.y - s * dy)
      const t = (i - 1 + s) * step
      const rank = pixels + (camera.position.distanceTo(ringPoint(ring, basis, t)) > toCentre ? FAR_HALF_PX : 0)
      if (!best || rank < best.rank) best = { t, pixels, rank }
    }
    previous = point
  }
  return best
}

const inverse = new Matrix4()
const own = new Ray()
/** Whether a ray meets the box round a shape. */
const onShape = (ray: Ray, shape: FreeShape): boolean =>
  own.copy(ray).applyMatrix4(inverse.copy(shapePose(useHouse.getState().doc, shape)).invert()).intersectsBox(shapeLocalBounds(shape))

interface Session {
  end: (commit: boolean) => void
  /** the press, in client pixels */
  from: Pixel
  moved: boolean
  /** the house the drag began on: if it changes (an undo, say), the drag no longer means what it did */
  doc: HouseDoc
  /** the shape as stored at the press, which every step of the turn starts from */
  shape: FreeShape
  /** the angle round the ring's plane where the press took hold; null for a ring seen edge-on */
  start: number | null
  /** for a ring seen edge-on: its direction on screen where it was taken, in pixels a radian */
  tangent: Pixel | null
  degrees: number
}

/** `quiet`: it stands round the shape's arrows, so it is thin until it is pointed at and lets them go first. */
function TurningRing({ ring, shape, quiet }: { ring: ShapeRing; shape: FreeShape; quiet: boolean }) {
  const get = useThree((s) => s.get)
  const session = useRef<Session | null>(null)
  const [hovered, setHovered] = useState(false)
  const [held, setHeld] = useState<number | null>(null)
  // An arrow or the shape's own drag has it, which is then shown elsewhere; only pressed, it is not.
  const carried = useShapeDrag(({ drag }) => drag !== null && (!drag.grip || isAway(drag.shape, drag.doc.shapes[drag.id]))) && held === null
  const basis = useMemo(() => ringBasis(ring.normal), [ring.normal])
  const plane = useMemo(
    () => new Plane().setFromNormalAndCoplanarPoint(new Vector3(ring.normal.x, ring.normal.y, ring.normal.z), new Vector3(ring.centre.x, ring.centre.y, ring.centre.z)),
    [ring.normal, ring.centre],
  )

  // Handles are drawn over everything, so they are picked before everything; among the rings the nearest on screen wins.
  const raycast = useMemo(
    () =>
      function (this: Mesh, raycaster: Raycaster, intersects: Intersection[]) {
        const { camera } = raycaster
        if (!camera) return
        const { size } = get()
        const pointer = onScreen(raycaster.ray.at(1, new Vector3()), camera, size)
        const near = pointer && nearestOnScreen(ring, basis, camera, size, pointer)
        if (!near || near.pixels > (quiet ? QUIET_REACH_PX : RING_REACH_PX) * touchScale()) return
        // Where it passes over the shape a press is the shape's own, as with the group's ring.
        if (quiet && onShape(raycaster.ray, shape)) return
        intersects.push({ distance: near.pixels / 1e5 + (quiet ? BEHIND_ARROWS : 0), point: ringPoint(ring, basis, near.t), object: this })
      },
    [get, ring, basis, quiet, shape],
  )

  // Unmounting (leaving edit mode, deselecting, the shape gone) abandons a turn.
  useEffect(() => () => session.current?.end(false), [])
  // Asked first, so that Select does not drop the selection with the drag.
  useToolKey(
    'Escape',
    () => {
      if (!session.current) return false
      session.current.end(false)
      return true
    },
    true,
  )

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    // The other buttons belong to the camera; v57: with Shift a press is never the ring's: a click adds, a drag draws the box (gestures).
    if (event.button !== 0 || addHeld(event)) return
    event.stopPropagation()
    session.current?.end(false)
    let start: number | null = null
    let tangent: Pixel | null = null
    if (Math.abs(event.ray.direction.dot(plane.normal)) >= EDGE_ON) {
      const on = event.ray.intersectPlane(plane, new Vector3())
      if (!on) return
      start = angleOnRing(ring, basis, on)
    } else {
      const t = angleOnRing(ring, basis, event.point)
      const { size } = get()
      const here = onScreen(ringPoint(ring, basis, t), event.camera, size)
      const ahead = onScreen(ringPoint(ring, basis, t + TANGENT_STEP), event.camera, size)
      if (!here || !ahead) return
      tangent = { x: (ahead.x - here.x) / TANGENT_STEP, y: (ahead.y - here.y) / TANGENT_STEP }
      if (Math.hypot(tangent.x, tangent.y) < MIN_TANGENT_PX) return
    }
    const target = event.target as Element
    target.setPointerCapture(event.pointerId)

    const end = (commit: boolean) => {
      const current = session.current
      if (!current) return
      session.current = null
      window.removeEventListener('pointerup', released)
      window.removeEventListener('pointercancel', cancelled)
      if (target.hasPointerCapture?.(event.pointerId)) target.releasePointerCapture(event.pointerId)
      if (!commit || current.moved) keepClick(event)
      setHeld(null)
      endShapeDrag(commit && useHouse.getState().doc === current.doc)
    }
    // On the window, so a release anywhere ends the turn, even above the horizon.
    const released = (up: PointerEvent) => {
      if (up.button === 0) end(true)
    }
    const cancelled = () => end(false)
    window.addEventListener('pointerup', released)
    window.addEventListener('pointercancel', cancelled)
    session.current = { end, from: { x: event.clientX, y: event.clientY }, moved: false, doc: useHouse.getState().doc, shape, start, tangent, degrees: 0 }
  }

  const onPointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    const current = session.current
    if (!current) return
    // The button is no longer down (the release went unseen), or the house changed under the turn: give it up.
    if (!(event.buttons & 1) || useHouse.getState().doc !== current.doc) return current.end(false)
    current.moved ||= Math.hypot(event.clientX - current.from.x, event.clientY - current.from.y) > clickSlop()
    if (!current.moved) return
    let angle: number
    if (current.tangent) {
      const { x, y } = current.tangent
      angle = ((event.clientX - current.from.x) * x + (event.clientY - current.from.y) * y) / (x * x + y * y)
    } else {
      const on = event.ray.intersectPlane(plane, new Vector3())
      if (!on || current.start === null) return
      angle = wrapAngle(angleOnRing(ring, basis, on) - current.start)
    }
    const degrees = turnDegrees(angle, fineHeld(event), false)
    setHeld(degrees)
    if (degrees === current.degrees) return
    current.degrees = degrees
    previewShape('turn', turnedShape(current.shape, ring.axis, inRadians(degrees)))
  }
  /** v57: a typed angle is a turn let go there. */
  const turnBy = (degrees: number) => {
    previewShape('turn', turnedShape(shape, ring.axis, inRadians(degrees)))
    endShapeDrag(true)
  }

  return (
    <>
      {quiet && carried ? null : (
        <TurnRing
          ring={{ centre: { x: ring.centre.x, z: ring.centre.z }, radius: ring.radius, y: ring.centre.y }}
          lit={hovered || held !== null}
          degrees={held}
          axis={ring.normal}
          thin={quiet}
          angle={{ now: inDegrees(shape.rotation[ring.axis]), stored: storedDegrees, onTurn: turnBy, word: quiet ? undefined : WORDS[ring.axis] }}
        />
      )}
      <mesh
        name={`${SHAPE_RING}${ring.axis}`}
        raycast={raycast}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerOver={(event) => {
          event.stopPropagation()
          setHovered(true)
        }}
        onPointerOut={() => setHovered(false)}
        onPointerUp={(event) => event.stopPropagation()}
        // v57: no onClick. A press that turned nothing is a click on what lies under the ring; one that did keeps its click (keepClick).
      >
        <meshBasicMaterial transparent opacity={0} depthTest={false} depthWrite={false} />
      </mesh>
    </>
  )
}

/**
 * The rings of one shape selected alone; `flat`: only the one it turns by where it lies, for beside its arrows (v57). Mount it keyed
 * by the shape, so a turn never carries over to another.
 */
export function ShapeRings({ shape, flat = false }: { shape: FreeShape; flat?: boolean }) {
  const doc = useHouse((s) => s.doc)
  const { relation } = useLevelPlace(shape.levelId)
  // From the shape as stored: while one ring is held, they all stay where the turn began.
  const rings = useMemo(() => shapeRings(doc, shape), [doc, shape])
  if (relation === 'above') return null
  return rings.filter(({ axis }) => !flat || axis === lyingAxis(shape)).map((ring) => <TurningRing key={ring.axis} ring={ring} shape={shape} quiet={flat} />)
}
