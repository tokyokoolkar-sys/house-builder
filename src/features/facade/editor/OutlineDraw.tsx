// v36 (SPEC v36 rule 13): a prism's outline. Drawing: a flat grid on the cell's front plane; each click adds a point (one
// that would cross an edge is refused), the first point or Enter closes it, Esc cancels. Once drawn, the selected
// prism's outline points show as handles that drag on its front face, one undo step a drag.
import { Line } from '@react-three/drei'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import { Euler, Matrix4, Plane, Quaternion, Vector3 } from 'three'
import { COLOR_POP } from '../../../core/constants'
import { useUI } from '../../../core/ui'
import type { CellPart, FacadeCell, Vec2 } from '../../../core/types'
import type { CellEditorTarget } from '../editorStore'
import { editCell, mm, moveOutlinePoint, shownOutline } from './cellEdit'
import { orbit } from './editorGeometry'
import { CROSSING, outlineClick, SNAP_MOVE, useEditorView } from './editorView'

const DEG = Math.PI / 180
const noRaycast = () => null
const INK = '#241b13'
const GRID_STEPS = [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1]

/** The drawing grid's step: the smallest round step giving at most about a dozen squares across the cell. */
const gridStep = (span: number) => GRID_STEPS.find((step) => span / step <= 12) ?? 1

export function OutlineDraw({ cell }: { cell: FacadeCell }) {
  const drawing = useEditorView((s) => s.drawing) ?? []
  const snap = useEditorView((s) => s.snap)
  const [hover, setHover] = useState<Vec2 | null>(null)
  const span = Math.max(cell.w, cell.h)
  const step = gridStep(span)
  const divisions = Math.ceil((span * 3) / step)
  const size = divisions * step
  const z = cell.d + 0.0005
  // Points sit on the 5 mm grid while snapping, else to the millimetre.
  const at = (event: ThreeEvent<PointerEvent | MouseEvent>): Vec2 => {
    const unit = snap ? SNAP_MOVE : 0.001
    return { x: mm(Math.round(event.point.x / unit) * unit), z: mm(Math.round(event.point.y / unit) * unit) }
  }
  const dot = span * 0.012
  const path = hover ? [...drawing, hover] : drawing
  return (
    <group>
      <gridHelper args={[size, divisions, INK, '#a8987f']} rotation-x={Math.PI / 2} position={[0, 0, z]} raycast={noRaycast} />
      <mesh
        position={[0, 0, z]}
        onPointerMove={(event) => {
          event.stopPropagation()
          setHover(at(event))
        }}
        onPointerOut={() => setHover(null)}
        onClick={(event) => {
          event.stopPropagation()
          // A press that turned the camera adds no point.
          if (event.delta > 3) return
          outlineClick(at(event), span * 0.04)
        }}
      >
        <planeGeometry args={[size, size]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {path.length >= 2 ? <Line points={path.map((p) => [p.x, p.z, z] as [number, number, number])} color={COLOR_POP} lineWidth={2} raycast={noRaycast} /> : null}
      {drawing.map((p, i) => (
        <mesh key={i} position={[p.x, p.z, z]} raycast={noRaycast}>
          {/* The first point is the bigger one: clicking it closes the outline. */}
          <sphereGeometry args={[i === 0 && drawing.length >= 3 ? dot * 1.8 : dot, 12, 8]} />
          <meshBasicMaterial color={i === 0 ? COLOR_POP : INK} />
        </mesh>
      ))}
    </group>
  )
}

/** R3F's event target, which captures the pointer for the object it was pressed on. */
const captured = (event: ThreeEvent<PointerEvent>) => event.target as unknown as Partial<Pick<Element, 'setPointerCapture' | 'releasePointerCapture'>>

/** The prism's frame without its sizes: where its outline points show, on its front face. */
function frameOf(part: CellPart): Matrix4 {
  return new Matrix4().compose(
    new Vector3(part.x, part.y, part.z),
    new Quaternion().setFromEuler(new Euler(part.pitch * DEG, part.yaw * DEG, part.roll * DEG)),
    new Vector3(1, 1, 1),
  )
}

export function OutlineHandles({ target, part, index }: { target: CellEditorTarget; part: CellPart; index: number }) {
  const get = useThree((s) => s.get)
  const [drag, setDrag] = useState<{ point: number; to: Vec2 } | null>(null)
  const dragging = drag !== null
  // The camera is held while a point is dragged; let go also when the handles go mid-drag (a Delete, an undo).
  useEffect(() => {
    if (dragging) return () => orbit(get, true)
  }, [dragging, get])
  const frame = useMemo(() => frameOf(part), [part])
  const shown = shownOutline(part)
  const points = shown.map((p, i) => (drag?.point === i ? drag.to : p))
  const front = part.sz / 2
  const dot = Math.max(part.sx, part.sy) * 0.025
  // The pointer's ray met with the prism's front face, in its own frame.
  const onFace = (event: ThreeEvent<PointerEvent>): Vec2 | null => {
    const normal = new Vector3(0, 0, 1).transformDirection(frame)
    const plane = new Plane().setFromNormalAndCoplanarPoint(normal, new Vector3(0, 0, front).applyMatrix4(frame))
    const hit = event.ray.intersectPlane(plane, new Vector3())
    if (!hit) return null
    const local = hit.applyMatrix4(frame.clone().invert())
    return { x: local.x, z: local.y }
  }
  const end = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    captured(event).releasePointerCapture?.(event.pointerId)
    orbit(get, true)
    if (!drag) return
    setDrag(null)
    const from = shown[drag.point]
    if (Math.hypot(from.x - drag.to.x, from.z - drag.to.z) < 0.0005) return
    let refused = false
    editCell(target, 'Cell: outline point', (cell) => {
      const moved = moveOutlinePoint(cell, index, drag.point, drag.to)
      refused = moved === null
      return moved
    })
    if (refused) useUI.getState().toast(CROSSING)
  }
  return (
    <group matrix={frame} matrixAutoUpdate={false}>
      <Line points={[...points, points[0]].map((p) => [p.x, p.z, front] as [number, number, number])} color={COLOR_POP} lineWidth={1.5} raycast={noRaycast} />
      {points.map((p, i) => (
        <mesh
          key={i}
          position={[p.x, p.z, front]}
          onPointerDown={(event) => {
            event.stopPropagation()
            captured(event).setPointerCapture?.(event.pointerId)
            orbit(get, false)
            setDrag({ point: i, to: shown[i] })
          }}
          onPointerMove={(event) => {
            if (drag?.point !== i) return
            event.stopPropagation()
            const to = onFace(event)
            if (to) setDrag({ point: i, to })
          }}
          onPointerUp={end}
          onPointerCancel={end}
        >
          <sphereGeometry args={[dot, 12, 8]} />
          <meshBasicMaterial color={drag?.point === i ? COLOR_POP : INK} />
        </mesh>
      ))}
    </group>
  )
}
