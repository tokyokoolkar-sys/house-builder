// The selected railing's handles (SPEC v15 rule 8): a dot on each point, which moves that point and snaps as the tool
// does; a dot at the middle of each run, which moves the whole railing. The drag previews while held and commits once on
// release. Handles sit at the railing's top, so the drag plane is level with them.
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { Mesh, Plane, Vector3, type Intersection, type Raycaster } from 'three'
import { useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Railing, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { handleColor, pixelsPerMetre } from '../../scene/handleLook'
import { HandleRim } from '../../scene/HandleRim'
import { clearSnapMark, eventSnapRadius } from '../snapping'
import { commitRailingEdit, moveWhole, movePoint, useRailingEditDraft } from './railingDrag'
import { railingSnap } from './railingSnap'
import { clickSlop, touchScale } from '../../core/pointer'

/** from far away a handle grows, to stay this many pixels across */
const HANDLE_MIN_PX = 16
const NODE_RADIUS = 0.07
const RUN_RADIUS = 0.05

const level = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()
const centre = new Vector3()
const seen = new Vector3()

/** Handles are drawn over the railing, so they are picked before it. */
function raycastFirst(this: Mesh, raycaster: Raycaster, intersects: Intersection[]): void {
  const own: Intersection[] = []
  Mesh.prototype.raycast.call(this, raycaster, own)
  if (!own.length) return
  const miss = raycaster.ray.distanceToPoint(this.getWorldPosition(centre))
  intersects.push({ ...own[0], distance: miss / 1000 })
}

interface Session {
  end: (commit: boolean) => void
  from: { x: number; y: number }
  moved: boolean
  /** where the press landed on the drag plane */
  press: Vec2
}

/** The railing a drag makes, from the point under the pointer, the railing as the drag began and where it was pressed. */
type Drag = (point: Vec2, event: ThreeEvent<PointerEvent>, from: Railing, press: Vec2) => Railing

interface HandleProps {
  railing: Railing
  name: string
  at: Vector3
  radius: number
  label: string
  drag: Drag
}

function RailingHandle({ railing, name, at, radius, label, drag }: HandleProps) {
  const mesh = useRef<Mesh>(null)
  const session = useRef<Session | null>(null)
  const [hovered, setHovered] = useState(false)
  const handle = `${railing.id}/${name}`
  const held = useRailingEditDraft((s) => s.edit?.handle === handle)

  // The scale is the mesh's own, so what can be picked grows with what is drawn.
  useFrame(({ camera, size }) => {
    const node = mesh.current
    if (!node) return
    const depth = -seen.copy(node.position).applyMatrix4(camera.matrixWorldInverse).z
    const metre = pixelsPerMetre(camera, size.height, depth)
    node.scale.setScalar(Math.max(1, HANDLE_MIN_PX * touchScale() / 2 / radius / metre))
  })

  // Unmounting (deselect, tool switch) abandons a drag.
  useEffect(() => () => session.current?.end(false), [])

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0) return
    event.stopPropagation()
    session.current?.end(false)
    const target = event.target as Element
    target.setPointerCapture(event.pointerId)
    const pressedOn = useHouse.getState().doc
    level.constant = -at.y
    const press = event.ray.intersectPlane(level, hit) ? { x: hit.x, z: hit.z } : { x: at.x, z: at.z }

    const end = (commit: boolean) => {
      if (!session.current) return
      session.current = null
      window.removeEventListener('pointerup', released)
      window.removeEventListener('pointercancel', cancelled)
      target.releasePointerCapture(event.pointerId)
      clearSnapMark()
      const { edit, setEdit } = useRailingEditDraft.getState()
      if (edit?.handle !== handle) return
      setEdit(null)
      if (commit) commitRailingEdit(label, pressedOn, edit.railing)
    }
    // On the window, so a release anywhere ends the drag.
    const released = (up: PointerEvent) => {
      if (up.button === 0) end(true)
    }
    const cancelled = () => end(false)
    window.addEventListener('pointerup', released)
    window.addEventListener('pointercancel', cancelled)
    session.current = { end, from: { x: event.clientX, y: event.clientY }, moved: false, press }
    useRailingEditDraft.getState().setEdit({ from: railing, railing, handle })
  }

  const onPointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    const active = session.current
    if (!active) return
    // The button is no longer down, so the release went unseen: abandon, commit nothing.
    if (!(event.buttons & 1)) return active.end(false)
    active.moved ||= Math.hypot(event.clientX - active.from.x, event.clientY - active.from.y) > clickSlop()
    const { edit, setEdit } = useRailingEditDraft.getState()
    if (!active.moved || edit?.handle !== handle) return
    if (!event.ray.intersectPlane(level, hit)) return
    const next = drag({ x: hit.x, z: hit.z }, event, edit.from, active.press)
    if (JSON.stringify(next) !== JSON.stringify(edit.railing)) setEdit({ ...edit, railing: next })
  }

  return (
    <mesh
      ref={mesh}
      name={`railing-handle:${name}`}
      position={[at.x, at.y, at.z]}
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
      <sphereGeometry args={[radius, 16, 12]} />
      <meshBasicMaterial color={handleColor(hovered || held)} transparent depthTest={false} depthWrite={false} />
      <HandleRim shape="sphere" radius={radius} renderOrder={10} />
    </mesh>
  )
}

/** The handles of one stored railing: its points and the middle of each run, at the railing's top. */
function RailingHandlesOf({ railing }: { railing: Railing }) {
  const place = useLevelPlace(railing.levelId)
  const top = place.base + (railing.base ?? 0) + railing.height
  const nodes = railing.nodes
  const nodeDrag =
    (index: number): Drag =>
    (point, event, from) =>
      movePoint(
        from,
        index,
        railingSnap(point, from.levelId, {
          y: top,
          radius: eventSnapRadius(event, point, top),
          ctrlKey: event.nativeEvent.ctrlKey,
          exclude: new Set([from.id]),
        }),
      )
  const wholeDrag: Drag = (point, _event, from, press) => moveWhole(from, point.x - press.x, point.z - press.z)
  return (
    <group>
      {nodes.map((p, i) => (
        <RailingHandle key={`node${i}`} railing={railing} name={`node:${i}`} at={new Vector3(p.x, top, p.z)} radius={NODE_RADIUS} label="Move railing point" drag={nodeDrag(i)} />
      ))}
      {nodes.slice(1).map((b, i) => {
        const a = nodes[i]
        return <RailingHandle key={`run${i}`} railing={railing} name={`run:${i}`} at={new Vector3((a.x + b.x) / 2, top, (a.z + b.z) / 2)} radius={RUN_RADIUS} label="Move railing" drag={wholeDrag} />
      })}
    </group>
  )
}

/** Shown under the select tool, for the one selected railing that is stored (a repeat's copy has no handles of its own, nor a follower's part). */
export function RailingHandles() {
  const selectedId = useUI((s) => (s.selection?.kind === 'railing' ? s.selection.id : null))
  const tool = useUI((s) => s.tool)
  const railing = useHouse((s) => (selectedId ? s.doc.railings[selectedId] : undefined))
  // v48 (SPEC v48 rule 6): a following screen has no handles of its own.
  if (tool !== 'select' || !railing || railing.follower !== undefined) return null
  return <RailingHandlesOf key={railing.id} railing={railing} />
}
