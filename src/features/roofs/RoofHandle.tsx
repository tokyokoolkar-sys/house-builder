// One draggable dot on the selected roof: pointer capture, preview while held,
// one commit on release. The wall bend handle's behaviour, for any roof change.
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { Vector3, type Mesh } from 'three'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { RoofShape } from '../../core/types'
import type { Point3 } from '../../scene/arrowMath'
import { useInCrowd, type HandleCrowd } from '../../scene/handleCrowd'
import { handleColor, pixelsPerMetre } from '../../scene/handleLook'
import { HandleNumber } from '../../scene/HandleNumber'
import { HandleRim } from '../../scene/HandleRim'
import { keepClick } from '../../scene/handleSession'
import { raycastFirst } from '../../scene/pickFirst'
import { usePressedTwice } from '../../scene/pressedTwice'
import { shownPlace } from '../../scene/shownPlace'
import { SmoothRing } from '../../scene/SmoothRing'
import { commitRoof } from './edit'
import { useRoofDraft } from './roofDraft'
import { clickSlop, doubleTap, fromFinger, tappedNode, touchScale } from '../../core/pointer'

/** from far away a handle grows, to stay this many pixels across */
const HANDLE_MIN_PX = 16

const seen = new Vector3()
const UP = { x: 0, y: 1, z: 0 }
/** v57: how far from its middle a handle reaches on screen, its rim with it: other numbers stand clear of that */
const HANDLE_REACH_PX = 11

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
  /** v20 rule 5: a finger tapped the handle */
  onTap?: () => void
  /** v20 rule 5: drawn as hovered (the node a finger picked) */
  lit?: boolean
  /** v46: a Smooth point's handle wears a ring (SPEC v46 rule 11) */
  ring?: boolean
  /** v57: a click on it that dragged nothing */
  onPick?: () => void
  /** v57: the handles it stands among, and its rank there (SPEC v55 rule 32) */
  crowd?: HandleCrowd
  rank?: number
}

export function RoofHandle({ roof, name, position, radius, label, drag, onDoubleClick, onHover, onTap, lit = false, ring = false, onPick, crowd, rank = 0 }: RoofHandleProps) {
  const mesh = useRef<Mesh>(null)
  const session = useRef<Session | null>(null)
  const [hovered, setHovered] = useState(false)
  const held = useRoofDraft((s) => s.edit?.handle === name)
  useInCrowd(crowd, rank, mesh, mesh, held)

  // The scale is the mesh's own, so what can be picked grows with what is drawn.
  useFrame(({ camera, size }) => {
    const handle = mesh.current
    if (!handle) return
    // How far in front of the camera, and what a metre there covers on screen.
    const depth = -seen.copy(handle.position).applyMatrix4(camera.matrixWorldInverse).z
    const metre = pixelsPerMetre(camera, size.height, depth)
    handle.scale.setScalar(Math.max(1, HANDLE_MIN_PX * touchScale() / 2 / radius / metre))
  })

  // Unmounting (deselect, tool switch, cutaway) abandons a drag; v46, and lets go of its hover (the + reads it).
  const hover = useRef(onHover)
  useEffect(() => {
    hover.current = onHover
  })
  useEffect(() => () => session.current?.end(false), [])
  useEffect(() => () => hover.current?.(false), [])
  // v57: asked first, so that Select does not drop the selection with the drag.
  useToolKey(
    'Escape',
    () => {
      if (!session.current) return false
      session.current.end(false)
      return true
    },
    true,
  )

  // v57: a double-click counts only when both its presses were here: the first may have been the click that selected the roof.
  const pressed = usePressedTwice()
  const twice = () => {
    if (pressed.twice()) onDoubleClick?.()
  }

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    // The other buttons belong to the camera.
    if (event.button !== 0) return
    // The handle takes the press; the ground and the roof behind it must not.
    event.stopPropagation()
    pressed.press()
    session.current?.end(false)
    const target = event.target as Element
    target.setPointerCapture(event.pointerId)
    // An undo or any other change while held: the release commits nothing, so the redo survives.
    const pressedOn = useHouse.getState().doc

    const end = (commit: boolean) => {
      const finished = session.current
      if (!finished) return
      session.current = null
      if (!commit || finished.moved) keepClick(event)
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
    held.moved ||= Math.hypot(event.clientX - held.from.x, event.clientY - held.from.y) > clickSlop()
    const { edit, setEdit } = useRoofDraft.getState()
    if (!held.moved || edit?.handle !== name) return
    const next = drag(event, edit.from)
    // Only a change is worth rebuilding the roof for.
    if (next && JSON.stringify(next) !== JSON.stringify(edit.roof)) setEdit({ ...edit, roof: next })
  }

  return (
    <>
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
        // Otherwise the ground behind hears the click and drops the selection. A finger's double-tap is its double-click
        // (v20 rule 1).
        onClick={(event) => {
          event.stopPropagation()
          if (event.delta <= clickSlop()) onPick?.()
          if (tappedNode(event)) onTap?.()
          if (doubleTap(event)) twice()
        }}
        onDoubleClick={(event) => {
          event.stopPropagation()
          // A finger's double-tap was taken by its second tap, above.
          if (!fromFinger(event)) twice()
        }}
      >
        <sphereGeometry args={[radius, 20, 14]} />
        <meshBasicMaterial color={handleColor(hovered || held || lit)} transparent depthTest={false} depthWrite={false} />
        <HandleRim shape="sphere" radius={radius} renderOrder={10} />
        {ring ? <SmoothRing radius={radius} color={handleColor(hovered || held || lit)} renderOrder={10} horizontal /> : null}
      </mesh>
      <HandleNumber name={name} word={label} at={() => shownPlace(mesh.current)} out={UP} value={() => null} reachPx={HANDLE_REACH_PX * touchScale()} held={held} />
    </>
  )
}
