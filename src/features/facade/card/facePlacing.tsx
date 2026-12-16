// v36 (SPEC v36 rule 11): a pattern's points, curves and band on its face in 3D, while its card is open. Placing a
// point: a dot follows the pointer over the face and a click sets it. Drawing a curve: each click adds a point, Enter or
// a double click ends it, Esc gives it up. Otherwise each point, curve vertex and band edge is a handle that drags
// along the face. Every click and every drag is one undo step. Face metres as phase A's engine (faceFrame).
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, Plane, Vector3, type Intersection, type Raycaster } from 'three'
import { COLOR_POP, HANDLE_COLOR } from '../../../core/constants'
import { bottomOf, useLevelPlace, wallTop } from '../../../core/levels'
import { clickSlop, touchScale } from '../../../core/pointer'
import { useHouse } from '../../../core/store'
import { useToolKey } from '../../../core/toolKeys'
import type { FacadePattern, Side, Wall } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { HandleRim } from '../../../scene/HandleRim'
import { handleColor, pixelsPerMetre } from '../../../scene/handleLook'
import { arcOf } from '../../walls/arc'
import { editPattern, withDriver } from '../facadeEdit'
import { faceFrame, faceToWorld, roundCentimetre, worldToFace, type FaceFrame } from './faceFrame'
import { dragPreview, handleSpecs, placedDriver, type HandleSpec } from './faceHandles'
import { stopPlacing, useFacePlacing } from './placingStore'

/** Handles and lines stand this far out of the face, so they are not lost in it. */
const LIFT = 0.02
const HANDLE_RADIUS = 0.06
const HANDLE_MIN_PX = 14
/** The click-catcher reaches this far past the face's edges, so a point can be set at its very edge. */
const MARGIN = 0.5

const noRaycast = () => null
const seen = new Vector3()
const hit = new Vector3()

/** Hits on what is drawn over the face come first, before the wall and the layer behind. */
function raycastFirst(this: Mesh, raycaster: Raycaster, intersects: Intersection[]): void {
  const own: Intersection[] = []
  Mesh.prototype.raycast.call(this, raycaster, own)
  if (own.length) intersects.push({ ...own[0], distance: 0 })
}

const planeOf = (frame: FaceFrame) => new Plane().setFromNormalAndCoplanarPoint(new Vector3(frame.out[0], 0, frame.out[1]), new Vector3(...frame.origin))

/** Where a pointer ray meets the face, in face metres rounded to a centimetre; null when it misses. */
function facePointOf(event: ThreeEvent<PointerEvent | MouseEvent>, frame: FaceFrame, plane: Plane): { x: number; y: number } | null {
  if (!event.ray.intersectPlane(plane, hit)) return null
  const p = worldToFace(frame, [hit.x, hit.y, hit.z])
  return { x: roundCentimetre(p.x), y: roundCentimetre(p.y) }
}

type Point3 = [number, number, number]

/**
 * Polylines drawn over everything, one pixel wide: plain line segments, which both renderers draw (drei's Line uses a
 * material the WebGPU renderer of the New look cannot build).
 */
function Polylines({ lines, color }: { lines: Point3[][]; color: string }) {
  const key = JSON.stringify(lines)
  const geometry = useMemo(() => {
    const flat: number[] = []
    for (const points of JSON.parse(key) as Point3[][]) for (let i = 1; i < points.length; i++) flat.push(...points[i - 1], ...points[i])
    return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(flat, 3))
  }, [key])
  useEffect(() => () => geometry.dispose(), [geometry])
  // No segments draws nothing: WebGPU warns about a draw of zero vertices.
  if (geometry.getAttribute('position').count === 0) return null
  return (
    <lineSegments geometry={geometry} renderOrder={9} raycast={noRaycast}>
      <lineBasicMaterial color={color} transparent depthTest={false} depthWrite={false} />
    </lineSegments>
  )
}

/** A dot that keeps a least size on screen. */
function Dot({ at, color, radius = HANDLE_RADIUS }: { at: [number, number, number]; color: string; radius?: number }) {
  const mesh = useRef<Mesh>(null)
  useScreenSize(mesh, radius)
  return (
    <mesh ref={mesh} position={at} renderOrder={10} raycast={noRaycast}>
      <sphereGeometry args={[radius, 16, 12]} />
      <meshBasicMaterial color={color} transparent depthTest={false} depthWrite={false} />
      <HandleRim shape="sphere" radius={radius} renderOrder={10} />
    </mesh>
  )
}

/** A handle's scale, so it keeps HANDLE_MIN_PX across from far away (as the railing's handles do). */
function useScreenSize(mesh: RefObject<Mesh | null>, radius: number) {
  useFrame(({ camera, size }) => {
    const node = mesh.current
    if (!node) return
    const depth = -seen.copy(node.position).applyMatrix4(camera.matrixWorldInverse).z
    const metre = pixelsPerMetre(camera, size.height, depth)
    node.scale.setScalar(Math.max(1, (HANDLE_MIN_PX * touchScale()) / 2 / radius / metre))
  })
}

interface HandleProps {
  spec: HandleSpec
  frame: FaceFrame
  plane: Plane
  wall: Wall
  side: Side
  stored: FacadePattern
}

/** One draggable handle: previews in the placing store while held, one commit on release. */
function FaceHandle({ spec, frame, plane, wall, side, stored }: HandleProps) {
  const mesh = useRef<Mesh>(null)
  const session = useRef<{ end: (commit: boolean) => void; from: { x: number; y: number }; moved: boolean; doc: unknown } | null>(null)
  const [hovered, setHovered] = useState(false)
  const held = useFacePlacing((s) => s.drag?.handle === spec.name)
  useScreenSize(mesh, HANDLE_RADIUS)
  useEffect(() => () => session.current?.end(false), [])

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0) return
    event.stopPropagation()
    session.current?.end(false)
    const target = event.target as Element
    target.setPointerCapture(event.pointerId)
    const end = (commit: boolean) => {
      if (!session.current) return
      const { moved, doc } = session.current
      session.current = null
      window.removeEventListener('pointerup', released)
      window.removeEventListener('pointercancel', cancelled)
      target.releasePointerCapture(event.pointerId)
      const { drag } = useFacePlacing.getState()
      if (drag?.handle !== spec.name) return
      useFacePlacing.setState({ drag: null })
      // An undo (or any other change) while held wins: the drag ends without putting its pattern back.
      if (commit && moved && useHouse.getState().doc === doc) editPattern(wall.id, side, spec.label, () => drag.pattern)
    }
    const released = (up: PointerEvent) => {
      if (up.button === 0) end(true)
    }
    const cancelled = () => end(false)
    window.addEventListener('pointerup', released)
    window.addEventListener('pointercancel', cancelled)
    session.current = { end, from: { x: event.clientX, y: event.clientY }, moved: false, doc: useHouse.getState().doc }
    useFacePlacing.setState({ drag: { handle: spec.name, pattern: stored } })
  }

  const onPointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    const active = session.current
    if (!active) return
    if (!(event.buttons & 1) || useHouse.getState().doc !== active.doc) return active.end(false)
    active.moved ||= Math.hypot(event.clientX - active.from.x, event.clientY - active.from.y) > clickSlop()
    if (!active.moved) return
    const point = facePointOf(event, frame, plane)
    if (!point) return
    useFacePlacing.setState({ drag: { handle: spec.name, pattern: dragPreview(spec, point, stored) } })
  }

  return (
    <mesh
      ref={mesh}
      name={`facade-handle:${spec.name}`}
      position={faceToWorld(frame, spec.x, spec.y, LIFT)}
      renderOrder={10}
      raycast={raycastFirst}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerOver={(event) => {
        event.stopPropagation()
        setHovered(true)
      }}
      onPointerOut={() => setHovered(false)}
      onClick={(event) => event.stopPropagation()}
    >
      <sphereGeometry args={[HANDLE_RADIUS, 16, 12]} />
      <meshBasicMaterial color={handleColor(hovered || held)} transparent depthTest={false} depthWrite={false} />
      <HandleRim shape="sphere" radius={HANDLE_RADIUS} renderOrder={10} />
    </mesh>
  )
}

function FaceHandlesOf({ wall, side, stored }: { wall: Wall; side: Side; stored: FacadePattern }) {
  const { base } = useLevelPlace(wall.levelId)
  const top = useHouse((s) => wallTop(s.doc, wall))
  const placing = useFacePlacing((s) => s.placing)
  const curve = useFacePlacing((s) => s.curve)
  const drag = useFacePlacing((s) => s.drag)
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null)
  const bottom = base + bottomOf(wall)
  const height = Math.max(0, top - bottomOf(wall))
  const frame = useMemo(() => faceFrame(wall, side, bottom), [wall, side, bottom])
  const plane = useMemo(() => (frame ? planeOf(frame) : null), [frame])
  const rule = placing ? stored.rules[placing.ruleIndex] : undefined

  // A rule that is no longer a point or curve (undo, another driver) ends the placing.
  useEffect(() => {
    if (placing && rule?.driver.kind !== placing.kind) stopPlacing()
  }, [placing, rule])

  const finishCurve = () => {
    if (!placing || placing.kind !== 'curve' || !rule) return
    const driver = placedDriver(rule.driver, 'curve', null, useFacePlacing.getState().curve)
    if (driver) editPattern(wall.id, side, 'Draw facade curve', withDriver(placing.ruleIndex, driver))
    stopPlacing()
  }
  useToolKey('Enter', () => {
    if (placing?.kind !== 'curve') return
    finishCurve()
    return true
  })
  // Asked first: Esc while placing only stops placing; the selection and the card stay (a second Esc is as before).
  useToolKey(
    'Escape',
    () => {
      if (!placing) return
      stopPlacing()
      return true
    },
    true,
  )

  if (!frame || !plane) return null
  const shown = drag?.pattern ?? stored
  const at = (x: number, y: number) => faceToWorld(frame, x, y, LIFT)

  const onClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    if (!placing || !rule || event.delta > clickSlop()) return
    const point = facePointOf(event, frame, plane)
    if (!point) return
    if (placing.kind === 'point') {
      const driver = placedDriver(rule.driver, 'point', point, [])
      if (driver) editPattern(wall.id, side, 'Place facade point', withDriver(placing.ruleIndex, driver))
      stopPlacing()
      return
    }
    useFacePlacing.setState((s) => ({ curve: [...s.curve, { x: point.x, z: point.y }] }))
  }

  const lines: Point3[][] = []
  for (const r of shown.rules) if (r.driver.kind === 'curve') lines.push(r.driver.points.map((p) => at(p.x, p.z)))
  const band = shown.band
  if (band) lines.push([at(band.x0, band.y0), at(band.x1, band.y0), at(band.x1, band.y1), at(band.x0, band.y1), at(band.x0, band.y0)])
  const drawn = curve.map((p) => at(p.x, p.z))
  const preview = hover && placing?.kind === 'curve' ? [...drawn, at(hover.x, hover.y)] : drawn
  const rotationY = Math.atan2(frame.out[0], frame.out[1])

  return (
    <group name="facade-face-handles">
      <Polylines lines={lines} color={HANDLE_COLOR} />
      {placing ? (
        <>
          <mesh
            name="facade-face-catcher"
            position={at(frame.length / 2, height / 2)}
            rotation-y={rotationY}
            raycast={raycastFirst}
            // A press on the face places; it never starts the wall's own drag beneath.
            onPointerDown={(event) => event.stopPropagation()}
            onPointerMove={(event) => {
              event.stopPropagation()
              setHover(facePointOf(event, frame, plane))
            }}
            onPointerOut={() => setHover(null)}
            onClick={onClick}
            onDoubleClick={(event) => {
              event.stopPropagation()
              finishCurve()
            }}
          >
            <planeGeometry args={[frame.length + 2 * MARGIN, height + 2 * MARGIN]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} side={DoubleSide} />
          </mesh>
          {hover ? <Dot at={at(hover.x, hover.y)} color={COLOR_POP} radius={HANDLE_RADIUS * 0.8} /> : null}
          {curve.map((p, i) => (
            <Dot key={i} at={at(p.x, p.z)} color={COLOR_POP} radius={HANDLE_RADIUS * 0.8} />
          ))}
          <Polylines lines={[preview]} color={COLOR_POP} />
        </>
      ) : (
        handleSpecs(shown).map((spec) => <FaceHandle key={spec.name} spec={spec} frame={frame} plane={plane} wall={wall} side={side} stored={stored} />)
      )}
    </group>
  )
}

/** Mounted beside the walls: the handles of the face whose pattern card is open, for the selected straight wall. */
export function PatternFaceHandles() {
  const face = useFacePlacing((s) => s.face)
  const tool = useUI((s) => s.tool)
  const selected = useUI((s) => (s.selection?.kind === 'wall' ? s.selection.id : null))
  const wall = useHouse((s) => (face ? s.doc.walls[face.wallId] : undefined))
  if (!face || !wall || tool !== 'select' || selected !== wall.id) return null
  const pattern = wall.facade?.[face.side]?.pattern
  if (!pattern || arcOf(wall)) return null
  return <FaceHandlesOf key={`${wall.id}:${face.side}`} wall={wall} side={face.side} stored={pattern} />
}
