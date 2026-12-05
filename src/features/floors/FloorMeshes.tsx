// Floors the user made: meshes, and while one is selected its outline and node handles.
import type { ThreeEvent } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import { memo, useEffect, useMemo } from 'react'
import { Mesh } from 'three'
import { COLOR_POP, FLOOR_Y, GROUND_LEVEL_ID } from '../../core/constants'
import { useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { FloorShape, HoveredNode, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useFloorGeometry, useStairHoles } from './floorGeometry'
import { floorMaterial, previewMaterial } from './materials'
import { SlabMesh } from './SlabMesh'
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

// Everything here is measured from the floor's level, and the group stands it there.
function FloorView({ floor }: { floor: FloorShape }) {
  const { base, relation } = useLevelPlace(floor.levelId)
  // A floor below the active level is only a picture.
  const active = relation === 'active'
  const selected = useUI((s) => s.selection?.kind === 'floor' && s.selection.id === floor.id)
  const selecting = useUI((s) => active && s.tool === 'select')
  const holes = useStairHoles(floor.levelId)
  const { drag, handlersFor } = useNodeDrag(floor, active)
  const nodes = drag ? drag.nodes : floor.nodes
  const geometry = useFloorGeometry(nodes, FLOOR_Y)
  const outline = useMemo(() => [...nodes, nodes[0]].map(({ x, z }) => [x, OUTLINE_Y, z] as [number, number, number]), [nodes])

  // Under any other tool the floor stays silent, so the press reaches the ground.
  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > CLICK_SLOP_PX) return
    event.stopPropagation()
    useUI.getState().setSelection({ kind: 'floor', id: floor.id })
  }

  if (relation === 'above') return null
  const surface = {
    onClick: selecting ? select : undefined,
    // Always passed, so that an inert floor can become pickable again.
    raycast: active ? Mesh.prototype.raycast : noRaycast,
  }

  return (
    <group position-y={base}>
      {floor.levelId === GROUND_LEVEL_ID ? (
        <mesh geometry={geometry} material={floorMaterial(floor.material)} receiveShadow {...surface} />
      ) : (
        <SlabMesh outline={nodes} holes={holes} top={FLOOR_Y} material={floor.material} {...surface} />
      )}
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
