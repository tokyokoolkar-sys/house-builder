// The floor tool: click to place nodes, close on the first node or Enter.
// Mounted only while the tool is active, so leaving the tool drops a half-drawn shape.
import { Line } from '@react-three/drei'
import { useState } from 'react'
import { COLOR_INVALID, COLOR_POP, FLOOR_Y, MIN_SHAPE_NODES } from '../../core/constants'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { useFloorGeometry } from './floorGeometry'
import { previewMaterial } from './materials'
import { addNode, canClose, closesShape, refusal, sameSpot, snapFloorPoint, wallEndpoints } from './shape'

/** A left press that travelled further than this was a drag, not a click. */
const CLICK_SLOP_PX = 4
const NODE_RADIUS = 0.12
const CURSOR_RADIUS = 0.07
/** above the floors, so the preview is never hidden under them */
const PREVIEW_Y = FLOOR_Y + 0.004
const DOT_Y = FLOOR_Y + 0.01
/** Drawn over the floors, never picked: the ground under it must keep the clicks. */
const noRaycast = () => null

function Dot({ at, radius, color }: { at: Vec2; radius: number; color: string }) {
  return (
    <mesh position={[at.x, DOT_Y, at.z]} rotation-x={-Math.PI / 2} raycast={noRaycast} renderOrder={2}>
      <circleGeometry args={[radius, 20]} />
      <meshBasicMaterial color={color} depthTest={false} />
    </mesh>
  )
}

function Fill({ nodes, invalid }: { nodes: readonly Vec2[]; invalid: boolean }) {
  const geometry = useFloorGeometry(nodes, PREVIEW_Y)
  return <mesh geometry={geometry} material={previewMaterial(invalid)} raycast={noRaycast} renderOrder={1} />
}

export function FloorTool() {
  const material = useUI((s) => s.floorMaterial)
  const [nodes, setNodes] = useState<readonly Vec2[]>([])
  // Snapped cursor point; null until the pointer has been over the lot.
  const [cursor, setCursor] = useState<Vec2 | null>(null)

  const snap = (point: Vec2) => snapFloorPoint(point, wallEndpoints(useHouse.getState().doc))
  // Closing now would be invalid. Only a shape of three or more nodes can close at all.
  const invalid = nodes.length >= MIN_SHAPE_NODES && !canClose(nodes)

  const close = () => {
    if (!canClose(nodes)) {
      useUI.getState().toast(refusal(nodes))
      return
    }
    const id = crypto.randomUUID()
    const outline = nodes.map(({ x, z }) => ({ x, z }))
    useHouse.getState().commit('Add floor', (draft) => {
      draft.floors[id] = { id, nodes: outline, material }
    })
    setNodes([])
  }

  useGroundPointer(0, {
    onMove: (point) => {
      const snapped = snap(point)
      setCursor((previous) => (previous && sameSpot(previous, snapped) ? previous : snapped))
    },
    onClick: (point, event) => {
      if (event.delta > CLICK_SLOP_PX) return
      const snapped = snap(point)
      if (closesShape(nodes, snapped)) close()
      else setNodes(addNode(nodes, snapped))
    },
  })

  // A key the tool has nothing to do with falls through: the handler returns false.
  useToolKey('Escape', () => {
    if (!nodes.length) return false
    setNodes([])
    return true
  })
  useToolKey('Enter', () => {
    if (nodes.length < MIN_SHAPE_NODES) return false
    close()
    return true
  })
  useToolKey('Backspace', () => {
    if (!nodes.length) return false
    setNodes(nodes.slice(0, -1))
    return true
  })

  const color = invalid ? COLOR_INVALID : COLOR_POP
  const outline = cursor ? [...nodes, cursor] : nodes

  return (
    <group>
      {nodes.length >= MIN_SHAPE_NODES ? <Fill nodes={nodes} invalid={invalid} /> : null}
      {outline.length >= 2 ? (
        <Line
          points={outline.map(({ x, z }) => [x, PREVIEW_Y, z] as [number, number, number])}
          color={color}
          lineWidth={2}
          raycast={noRaycast}
        />
      ) : null}
      {nodes.map((node, i) => (
        <Dot key={i} at={node} radius={NODE_RADIUS} color={color} />
      ))}
      {cursor ? <Dot at={cursor} radius={CURSOR_RADIUS} color={color} /> : null}
    </group>
  )
}
