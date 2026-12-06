// The handles on a selected opening's edges: drag one to resize the hole.
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { Group, Mesh, Plane, Vector3, type Intersection, type Raycaster } from 'three'
import { COLOR_POP } from '../../core/constants'
import { levelBase } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { Opening, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { openingPlacement, useWallCutHeight, wallClosestAlong } from '../walls'
import { placedOf, resizeOpening } from './edit'
import { isDragging } from './drag'
import { useOpeningGhost } from './ghostStore'
import { FRAME_DEPTH } from './openingModel'
import { centreHeight, hiddenByCut } from './placement'
import { resized, resizeEdges, type Edge } from './resize'
import { useResizePreview } from './resizeStore'

const HANDLE_RADIUS = 0.09
/** from far away a handle grows, to stay this many pixels across */
const HANDLE_MIN_PX = 16
/** a press that travelled no further than this is a click, not a drag */
const CLICK_SLOP_PX = 4
/** below this |cos| between the view ray and the wall's normal, the wall's plane is seen too edge-on to read */
const GRAZING = 0.35
const EDGE_ON = 0.1

const UP = new Vector3(0, 1, 0)
const hit = new Vector3()
const seen = new Vector3()

/** The handles are drawn over everything, so they are also picked before everything. */
function raycastFirst(this: Mesh, raycaster: Raycaster, intersects: Intersection[]): void {
  const own: Intersection[] = []
  Mesh.prototype.raycast.call(this, raycaster, own)
  for (const found of own) intersects.push({ ...found, distance: 0 })
}

interface Session {
  /** ends the drag; commit: true when the button was released, false when it is abandoned */
  end: (commit: boolean) => void
  edge: Edge
  /** fixed at the press, so the preview never moves the plane it is read from */
  plane: Plane
  from: { x: number; y: number }
  dragging: boolean
}

function Handles({ opening, wall }: { opening: Opening; wall: Wall }) {
  const preview = useResizePreview((s) => (s.preview?.id === opening.id ? s.preview.placed : null))
  const { spec, offset } = preview ?? placedOf(opening)
  const { center, rotationY } = openingPlacement(wall, offset, spec.width)
  // The handles sit on the wall's level, the same base the opening itself is drawn at.
  const base = useHouse((s) => levelBase(s.doc, wall.levelId))
  // Events can outrun renders, so the handlers read the ref.
  const session = useRef<Session | null>(null)
  const face = useRef<Group>(null)

  useFrame(({ camera, size }) => {
    const group = face.current
    if (!group?.parent) return
    // On whichever face of the wall the camera is looking at.
    group.parent.updateWorldMatrix(true, false)
    const side = group.parent.worldToLocal(seen.copy(camera.position)).z < 0 ? -1 : 1
    group.position.z = (side * FRAME_DEPTH) / 2
    group.updateWorldMatrix(false, true)
    // The scale is each mesh's own, so what can be picked grows with what is drawn.
    for (const mesh of group.children) {
      const depth = -mesh.getWorldPosition(seen).applyMatrix4(camera.matrixWorldInverse).z
      const pixelsPerMetre = (camera.projectionMatrix.elements[5] * size.height) / 2 / depth
      mesh.scale.setScalar(Math.max(1, HANDLE_MIN_PX / 2 / HANDLE_RADIUS / pixelsPerMetre))
    }
  })

  useEffect(() => () => session.current?.end(false), [])
  useToolKey('Escape', () => session.current?.end(false))

  const press = (edge: Edge) => (event: ThreeEvent<PointerEvent>) => {
    // The other buttons belong to the camera.
    if (event.button !== 0) return
    event.stopPropagation()
    session.current?.end(false)
    const target = event.target as Element
    target.setPointerCapture(event.pointerId)
    const { doc } = useHouse.getState()

    // The wall's vertical plane, through the pressed handle so that it stays under the cursor.
    // Seen nearly edge-on (top-down), the side edges are read on the level plane instead.
    const across = new Vector3(Math.sin(rotationY), 0, Math.cos(rotationY))
    const level = (edge === 'start' || edge === 'end') && Math.abs(event.ray.direction.dot(across)) < GRAZING
    const through = event.eventObject.getWorldPosition(new Vector3())

    const end = (commit: boolean) => {
      if (!session.current) return
      session.current = null
      window.removeEventListener('pointerup', released)
      window.removeEventListener('pointercancel', cancelled)
      target.releasePointerCapture(event.pointerId)
      const shown = useResizePreview.getState().preview
      useResizePreview.setState({ preview: null })
      // An undo or a delete during the drag changed the house under it: drop the drag.
      if (commit && shown && useHouse.getState().doc === doc) resizeOpening(opening.id, shown.placed)
    }
    // On the window, so a release anywhere ends the drag, even above the horizon.
    const released = (up: PointerEvent) => {
      if (up.button === 0) end(true)
    }
    const cancelled = () => end(false)
    window.addEventListener('pointerup', released)
    window.addEventListener('pointercancel', cancelled)
    session.current = {
      end,
      edge,
      plane: new Plane().setFromNormalAndCoplanarPoint(level ? UP : across, through),
      from: { x: event.clientX, y: event.clientY },
      dragging: false,
    }
  }

  const move = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    const held = session.current
    if (!held) return
    // The button is no longer down, so the release went unseen: abandon, commit nothing.
    if (!(event.buttons & 1)) return held.end(false)
    held.dragging ||= Math.hypot(event.clientX - held.from.x, event.clientY - held.from.y) > CLICK_SLOP_PX
    if (!held.dragging) return
    // A ray that misses the plane, or runs along it, keeps the last size.
    if (Math.abs(event.ray.direction.dot(held.plane.normal)) < EDGE_ON) return
    if (!event.ray.intersectPlane(held.plane, hit)) return
    const alongWall = held.edge === 'start' || held.edge === 'end'
    // A height is measured from the level's floor, not the lot's.
    const at = alongWall ? wallClosestAlong(wall, { x: hit.x, z: hit.z }) : hit.y - base
    // Always from the committed opening, so each move stands on its own.
    useResizePreview.setState({ preview: { id: opening.id, placed: resized(placedOf(opening), held.edge, at) } })
  }

  const spots: Record<Edge, [x: number, y: number]> = {
    start: [-spec.width / 2, 0],
    end: [spec.width / 2, 0],
    top: [0, spec.height / 2],
    bottom: [0, -spec.height / 2],
  }

  // Only the sides: the head and the sill have their arrows (OpeningArrows).
  const sides = resizeEdges(spec.fill).filter((edge) => edge === 'start' || edge === 'end')

  return (
    <group position={[center.x, base + centreHeight(spec), center.z]} rotation-y={rotationY}>
      <group ref={face}>
        {sides.map((edge) => (
          <mesh
            key={edge}
            name={`resize-${edge}`}
            position={[...spots[edge], 0]}
            renderOrder={10}
            raycast={raycastFirst}
            onPointerDown={press(edge)}
            onPointerMove={move}
            // Otherwise whatever is behind hears the click and takes the selection.
            onClick={(event) => event.stopPropagation()}
          >
            <sphereGeometry args={[HANDLE_RADIUS, 20, 14]} />
            <meshBasicMaterial color={COLOR_POP} transparent depthTest={false} depthWrite={false} />
          </mesh>
        ))}
      </group>
    </group>
  )
}

/**
 * The handles of the selected opening, under the select tool only. None while the
 * cutaway hides the opening or a move drag stands in for it. Unmounting (deselect,
 * tool switch) abandons a drag.
 */
export function ResizeHandles() {
  const id = useUI((s) => (s.tool === 'select' && s.selection?.kind === 'opening' ? s.selection.id : null))
  const opening = useHouse((s) => (id === null ? undefined : s.doc.openings[id]))
  const wall = useHouse((s) => (opening ? s.doc.walls[opening.wallId] : undefined))
  const cutHeight = useWallCutHeight(opening?.wallId ?? '')
  const moving = useOpeningGhost((s) => (opening ? isDragging(s.ghost, opening.id, opening.offset) : false))
  if (!opening || !wall || moving || hiddenByCut(opening, cutHeight)) return null
  // Keyed, so a drag never carries over to another opening.
  return <Handles key={opening.id} opening={opening} wall={wall} />
}
