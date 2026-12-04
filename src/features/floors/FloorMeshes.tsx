// Floors the user made: meshes, and while one is selected its outline and node handles.
import type { ThreeEvent } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import { memo, useEffect, useMemo } from 'react'
import { COLOR_POP, FLOOR_Y } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { FloorShape, HoveredNode, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useFloorGeometry } from './floorGeometry'
import { floorMaterial, previewMaterial } from './materials'
import { useNodeDrag, type NodeHandlers } from './useNodeDrag'

/** A left press that travelled further than this was a drag, not a click. */
const CLICK_SLOP_PX = 4
const HANDLE_RADIUS = 0.16
const HANDLE_HOVER_SCALE = 1.35
const HANDLE_Y = FLOOR_Y + 0.02
const OUTLINE_Y = FLOOR_Y + 0.015
/** lifts the drag preview a hair above the floor it covers */
const PREVIEW_LIFT = 0.003
const noRaycast = () => null

const isHovering = (hovered: HoveredNode | null, floorId: string, index: number) =>
  hovered?.kind === 'floor' && hovered.id === floorId && hovered.index === index

interface HandleProps {
  floorId: string
  index: number
  at: Vec2
  handlers: NodeHandlers
}

function Handle({ floorId, index, at, handlers }: HandleProps) {
  const hovered = useUI((s) => isHovering(s.hoveredNode, floorId, index))

  // Unmounting (selection moved on, or a point was deleted) must not leave a stale hover behind.
  useEffect(
    () => () => {
      const { hoveredNode, setHoveredNode } = useUI.getState()
      if (isHovering(hoveredNode, floorId, index)) setHoveredNode(null)
    },
    [floorId, index],
  )

  return (
    <mesh
      position={[at.x, HANDLE_Y, at.z]}
      rotation-x={-Math.PI / 2}
      scale={hovered ? HANDLE_HOVER_SCALE : 1}
      onPointerDown={handlers.onPointerDown}
      onPointerMove={handlers.onPointerMove}
      onPointerUp={handlers.onPointerUp}
      onLostPointerCapture={handlers.onLostPointerCapture}
      onPointerOver={(event) => {
        event.stopPropagation()
        useUI.getState().setHoveredNode({ kind: 'floor', id: floorId, index })
      }}
      onPointerOut={(event) => {
        event.stopPropagation()
        const { hoveredNode, setHoveredNode } = useUI.getState()
        if (isHovering(hoveredNode, floorId, index)) setHoveredNode(null)
      }}
      // The handle takes the click, so a selected floor is not deselected by it.
      onClick={(event) => event.stopPropagation()}
    >
      <circleGeometry args={[HANDLE_RADIUS, 24]} />
      <meshBasicMaterial color={COLOR_POP} depthTest={false} />
    </mesh>
  )
}

function FloorView({ floor }: { floor: FloorShape }) {
  const selected = useUI((s) => s.selection?.kind === 'floor' && s.selection.id === floor.id)
  const selecting = useUI((s) => s.tool === 'select')
  const { drag, handlersFor } = useNodeDrag(floor)
  const nodes = drag ? drag.nodes : floor.nodes
  const geometry = useFloorGeometry(nodes, FLOOR_Y)
  const outline = useMemo(() => [...nodes, nodes[0]].map(({ x, z }) => [x, OUTLINE_Y, z] as [number, number, number]), [nodes])

  // Under any other tool the floor stays silent, so the press reaches the ground.
  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > CLICK_SLOP_PX) return
    event.stopPropagation()
    useUI.getState().setSelection({ kind: 'floor', id: floor.id })
  }

  return (
    <group>
      <mesh
        geometry={geometry}
        material={floorMaterial(floor.material)}
        receiveShadow
        onClick={selecting ? select : undefined}
      />
      {drag ? (
        <mesh geometry={geometry} material={previewMaterial(!drag.valid)} position-y={PREVIEW_LIFT} raycast={noRaycast} />
      ) : null}
      {selected && selecting ? (
        <>
          <Line points={outline} color={COLOR_POP} lineWidth={3} raycast={noRaycast} />
          {nodes.map((node, index) => (
            <Handle key={index} floorId={floor.id} index={index} at={node} handlers={handlersFor(index)} />
          ))}
        </>
      ) : null}
    </group>
  )
}

// Compared by value: every commit clones the whole doc, so identities always change.
const StoredFloor = memo(FloorView, (before, after) => JSON.stringify(before.floor) === JSON.stringify(after.floor))

export function StoredFloors() {
  const floors = useHouse((s) => s.doc.floors)
  return Object.values(floors).map((floor) => <StoredFloor key={floor.id} floor={floor} />)
}
