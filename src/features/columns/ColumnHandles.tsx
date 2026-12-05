// The selected column's two handles: one on top sets the height, one on a side sets the width.
// They are drawn over everything and picked first, so the column's own body never hides them.
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useRef } from 'react'
import { Mesh, Plane, Vector3, type Intersection, type Raycaster } from 'three'
import { COLOR_POP } from '../../core/constants'
import { levelBase } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Column } from '../../core/types'
import { useUI } from '../../core/ui'
import { beginColumnDrag, endColumnDrag, pastClickSlop, updateColumnDrag, useColumnDrag, type ColumnDragKind } from './columnDrag'
import { heightFromDrag, visibleHeight, widthFromDrag } from './columnRules'

const HANDLE_RADIUS = 0.09
/** from far away the handle grows, to stay this many pixels across */
const HANDLE_MIN_PX = 14

// Drag planes, rebuilt per move from the column's own centre; module-level to avoid per-event allocation.
const vertical = new Plane()
const level = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()
const seen = new Vector3()

/** The handle is drawn over everything, so it is also picked before everything. */
function raycastFirst(this: Mesh, raycaster: Raycaster, intersects: Intersection[]): void {
  const own: Intersection[] = []
  Mesh.prototype.raycast.call(this, raycaster, own)
  for (const found of own) intersects.push({ ...found, distance: 0 })
}

interface KnobProps {
  position: [number, number, number]
  onPointerDown: (event: ThreeEvent<PointerEvent>) => void
  onPointerMove: (event: ThreeEvent<PointerEvent>) => void
}

function Knob({ position, onPointerDown, onPointerMove }: KnobProps) {
  const mesh = useRef<Mesh>(null)
  // The scale is the mesh's own, so what can be picked grows with what is drawn.
  useFrame(({ camera, size }) => {
    const knob = mesh.current
    if (!knob) return
    // How far in front of the camera, and what a metre there covers on screen.
    const depth = -seen.copy(knob.position).applyMatrix4(camera.matrixWorldInverse).z
    const pixelsPerMetre = (camera.projectionMatrix.elements[5] * size.height) / 2 / depth
    knob.scale.setScalar(Math.max(1, HANDLE_MIN_PX / 2 / HANDLE_RADIUS / pixelsPerMetre))
  })

  return (
    <mesh
      ref={mesh}
      position={position}
      renderOrder={10}
      raycast={raycastFirst}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      // Otherwise the ground behind hears the click and drops the selection.
      onClick={(event) => event.stopPropagation()}
    >
      <sphereGeometry args={[HANDLE_RADIUS, 20, 14]} />
      <meshBasicMaterial color={COLOR_POP} depthTest={false} depthWrite={false} />
    </mesh>
  )
}

/**
 * Only the drag this handle started moves the column. The check comes before stopPropagation, so
 * the body or the other handle, which the pointer may pass over, still receives the event.
 */
function activeDrag(kind: ColumnDragKind, id: string) {
  const { drag } = useColumnDrag.getState()
  return drag && drag.kind === kind && drag.id === id ? drag : null
}

export function ColumnHandles({ column }: { column: Column }) {
  // While a handle is dragged, the handles sit where the dragged column is.
  const drawn = useColumnDrag((s) => (s.drag?.id === column.id ? s.drag.column : column))
  const cutaway = useUI((s) => s.cutaway)
  // The handles follow the column's level floor; the heights they read are measured from it.
  const base = useHouse((s) => levelBase(s.doc, column.levelId))
  const isActive = useUI((s) => s.activeLevelId === column.levelId)
  const { at, width, height } = drawn
  // Under the down cutaway the column is a stub, so its width handle sits on the stub, not the true height.
  const widthY = base + visibleHeight(height, cutaway, isActive) / 2

  const pressFor = (kind: ColumnDragKind) => (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0) return
    event.stopPropagation()
    beginColumnDrag(column, kind, event)
  }

  // A vertical plane through the column's axis, facing the camera: the height under the pointer is the height.
  const dragHeight = (event: ThreeEvent<PointerEvent>) => {
    const drag = activeDrag('height', column.id)
    if (!drag) return
    event.stopPropagation()
    if (!(event.buttons & 1)) return endColumnDrag(false)
    if (!pastClickSlop(drag, event)) return
    const centre = drag.column.at
    const floor = levelBase(useHouse.getState().doc, drag.column.levelId)
    const toCamera = new Vector3(event.camera.position.x - centre.x, 0, event.camera.position.z - centre.z)
    if (toCamera.lengthSq() === 0) toCamera.set(0, 0, 1)
    vertical.setFromNormalAndCoplanarPoint(toCamera.normalize(), new Vector3(centre.x, floor, centre.z))
    if (!event.ray.intersectPlane(vertical, hit)) return
    updateColumnDrag({ ...drag.column, height: heightFromDrag(hit.y - floor) })
  }

  // A horizontal plane at the width handle's height: the handle stays under the cursor.
  const dragWidth = (event: ThreeEvent<PointerEvent>) => {
    const drag = activeDrag('width', column.id)
    if (!drag) return
    event.stopPropagation()
    if (!(event.buttons & 1)) return endColumnDrag(false)
    if (!pastClickSlop(drag, event)) return
    const { doc } = useHouse.getState()
    const { activeLevelId, cutaway: current } = useUI.getState()
    const widthPlane = levelBase(doc, drag.column.levelId) + visibleHeight(drag.column.height, current, activeLevelId === drag.column.levelId) / 2
    level.constant = -widthPlane
    if (!event.ray.intersectPlane(level, hit)) return
    const distance = Math.hypot(hit.x - drag.column.at.x, hit.z - drag.column.at.z)
    updateColumnDrag({ ...drag.column, width: widthFromDrag(distance) })
  }

  return (
    <>
      <Knob position={[at.x, base + height, at.z]} onPointerDown={pressFor('height')} onPointerMove={dragHeight} />
      <Knob position={[at.x + width / 2, widthY, at.z]} onPointerDown={pressFor('width')} onPointerMove={dragWidth} />
    </>
  )
}
