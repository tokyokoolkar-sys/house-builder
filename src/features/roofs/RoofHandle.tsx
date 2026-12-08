// One draggable dot on the selected roof: pointer capture, preview while held,
// one commit on release. The wall bend handle's behaviour, for any roof change.
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { Mesh, Vector3, type Intersection, type Raycaster } from 'three'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { RoofShape } from '../../core/types'
import type { Point3 } from '../../scene/arrowMath'
import { handleColor } from '../../scene/handleLook'
import { HandleRim } from '../../scene/HandleRim'
import { commitRoof } from './edit'
import { useRoofDraft } from './roofDraft'

/** from far away a handle grows, to stay this many pixels across */
const HANDLE_MIN_PX = 16
/** a press that travelled no further than this is a click, not a drag */
const CLICK_SLOP_PX = 4

const seen = new Vector3()
const centre = new Vector3()

/**
 * Handles are drawn over everything, so they are picked before everything. Among
 * themselves, the one whose centre the pointer is closest to wins.
 */
function raycastFirst(this: Mesh, raycaster: Raycaster, intersects: Intersection[]): void {
  const own: Intersection[] = []
  Mesh.prototype.raycast.call(this, raycaster, own)
  if (!own.length) return
  const miss = raycaster.ray.distanceToPoint(this.getWorldPosition(centre))
  intersects.push({ ...own[0], distance: miss / 1000 })
}

interface Session {
  /** commit: true when the button was released, false when the drag is abandoned */
  end: (commit: boolean) => void
  from: { x: number; y: number }
  moved: boolean
}

interface RoofHandleProps {
  roof: RoofShape
  /** names this handle among the roof's, e.g. "edge:1" */
  name: string
  position: Point3
  radius: number
  /** the undo step's label */
  label: string
  /** the roof this pointer position asks for, or null when the ray cannot say */
  drag: (event: ThreeEvent<PointerEvent>, from: RoofShape) => RoofShape | null
  onDoubleClick?: () => void
  onHover?: (over: boolean) => void
}

export function RoofHandle({ roof, name, position, radius, label, drag, onDoubleClick, onHover }: RoofHandleProps) {
  const mesh = useRef<Mesh>(null)
  const session = useRef<Session | null>(null)
  const [hovered, setHovered] = useState(false)
  const held = useRoofDraft((s) => s.edit?.handle === name)

  // The scale is the mesh's own, so what can be picked grows with what is drawn.
  useFrame(({ camera, size }) => {
    const handle = mesh.current
    if (!handle) return
    // How far in front of the camera, and what a metre there covers on screen.
    const depth = -seen.copy(handle.position).applyMatrix4(camera.matrixWorldInverse).z
    const pixelsPerMetre = (camera.projectionMatrix.elements[5] * size.height) / 2 / depth
    handle.scale.setScalar(Math.max(1, HANDLE_MIN_PX / 2 / radius / pixelsPerMetre))
  })

  // Unmounting (deselect, tool switch, cutaway) abandons a drag.
  useEffect(() => () => session.current?.end(false), [])
  useToolKey('Escape', () => {
    if (!session.current) return false
    session.current.end(false)
    return true
  })

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    // The other buttons belong to the camera.
    if (event.button !== 0) return
    // The handle takes the press; the ground and the roof behind it must not.
    event.stopPropagation()
    session.current?.end(false)
    const target = event.target as Element
    target.setPointerCapture(event.pointerId)
    // An undo or any other change while held: the release commits nothing, so the redo survives.
    const pressedOn = useHouse.getState().doc

    const end = (commit: boolean) => {
      if (!session.current) return
      session.current = null
      window.removeEventListener('pointerup', released)
      window.removeEventListener('pointercancel', cancelled)
      target.releasePointerCapture(event.pointerId)
      const { edit, setEdit } = useRoofDraft.getState()
      if (edit?.handle !== name) return
      setEdit(null)
      if (commit && useHouse.getState().doc === pressedOn) commitRoof(label, edit.from, edit.roof)
    }
    // On the window, so a release anywhere ends the drag, even above the horizon.
    const released = (up: PointerEvent) => {
      if (up.button === 0) end(true)
    }
    const cancelled = () => end(false)
    window.addEventListener('pointerup', released)
    window.addEventListener('pointercancel', cancelled)
    session.current = { end, from: { x: event.clientX, y: event.clientY }, moved: false }
    useRoofDraft.getState().setEdit({ from: roof, roof, handle: name })
  }

  const onPointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    const held = session.current
    if (!held) return
    // The button is no longer down, so the release went unseen: abandon, commit nothing.
    if (!(event.buttons & 1)) return held.end(false)
    held.moved ||= Math.hypot(event.clientX - held.from.x, event.clientY - held.from.y) > CLICK_SLOP_PX
    const { edit, setEdit } = useRoofDraft.getState()
    if (!held.moved || edit?.handle !== name) return
    const next = drag(event, edit.from)
    // Only a change is worth rebuilding the roof for.
    if (next && JSON.stringify(next) !== JSON.stringify(edit.roof)) setEdit({ ...edit, roof: next })
  }

  return (
    <mesh
      ref={mesh}
      name={`roof-handle:${name}`}
      position={[position.x, position.y, position.z]}
      renderOrder={10}
      raycast={raycastFirst}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerOver={(event) => {
        event.stopPropagation()
        setHovered(true)
        onHover?.(true)
      }}
      onPointerOut={() => {
        setHovered(false)
        onHover?.(false)
      }}
      // Otherwise the ground behind hears the click and drops the selection.
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => {
        event.stopPropagation()
        onDoubleClick?.()
      }}
    >
      <sphereGeometry args={[radius, 20, 14]} />
      <meshBasicMaterial color={handleColor(hovered || held)} transparent depthTest={false} depthWrite={false} />
      <HandleRim shape="sphere" radius={radius} renderOrder={10} />
    </mesh>
  )
}
