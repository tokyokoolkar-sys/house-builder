// The saved voids: their railings, the surface that selects one, and while one is selected its
// outline and, in edit mode, its node handles. The hole itself is cut by the floors' slabs.
import { Line } from '../../scene/lines/Line'
import { memo, useEffect, useMemo } from 'react'
import { DoubleSide } from 'three'
import { FLOOR_Y, HANDLE_COLOR } from '../../core/constants'
import { useLevelPlace } from '../../core/levels'
import { useView } from '../../core/view'
import type { HoveredNode, Id, Vec2, Void } from '../../core/types'
import { useEditing, useUI } from '../../core/ui'
import { handleColor } from '../../scene/handleLook'
import { HandleRim } from '../../scene/HandleRim'
import { useWaits } from '../../scene/handled'
import { useFloorGeometry } from '../floors/floorGeometry'
import { BendHandle } from '../floors/EdgeBendHandle'
import { floorBulges, floorOutline } from '../floors/floorOutline'
import { useEdgeBend } from '../floors/useEdgeBend'
import { edgeOf } from '../roofs/outline'
import { arcLength, pointAt } from '../walls/arc'
import { previewMaterial } from '../floors/materials'
import { Railing } from './RailingMeshes'
import { useVoidDrag, type NodeHandlers } from './useVoidDrag'
import { pickData } from '../../core/pick'
import { useIsHidden } from '../../core/visibility'
import { tappedNode } from '../../core/pointer'
import { keepsPress, selects } from '../railings/railingPress'

const HANDLE_RADIUS = 0.16
const HANDLE_HOVER_SCALE = 1.35
const HANDLE_Y = FLOOR_Y + 0.02
const OUTLINE_Y = FLOOR_Y + 0.015
const PREVIEW_Y = FLOOR_Y + 0.003
/** a hair above drawn floors, so a click inside the void selects it, not a floor drawn across it */
const PICK_Y = FLOOR_Y + 0.001
const noRaycast = () => null

/** Unseen, and skipped by the depth-of-field's pointer, which looks only at visible materials. */
function PickSurface({ id, nodes }: { id: Id; nodes: readonly Vec2[] }) {
  const geometry = useFloorGeometry(nodes, PICK_Y)
  return (
    <mesh name="void-pick" geometry={geometry} onClick={selects({ kind: 'void', id })}>
      <meshBasicMaterial visible={false} side={DoubleSide} />
    </mesh>
  )
}

const isHovering = (hovered: HoveredNode | null, id: Id, index: number) =>
  hovered?.kind === 'void' && hovered.id === id && hovered.index === index

function Handle({ id, index, at, held, handlers }: { id: Id; index: number; at: Vec2; held: boolean; handlers: NodeHandlers }) {
  // v20 rule 5: the node a finger picked is drawn as hovered.
  const hovered = useUI((s) => isHovering(s.hoveredNode ?? s.pickedNode, id, index))

  // Unmounting (selection moved on, or a point was deleted) must not leave a stale hover (or pick) behind.
  useEffect(
    () => () => {
      const { hoveredNode, setHoveredNode, pickedNode, setPickedNode } = useUI.getState()
      if (isHovering(hoveredNode, id, index)) setHoveredNode(null)
      if (isHovering(pickedNode, id, index)) setPickedNode(null)
    },
    [id, index],
  )

  return (
    <mesh
      position={[at.x, HANDLE_Y, at.z]}
      rotation-x={-Math.PI / 2}
      scale={hovered ? HANDLE_HOVER_SCALE : 1}
      renderOrder={10}
      onPointerDown={handlers.onPointerDown}
      onPointerMove={handlers.onPointerMove}
      onPointerOver={(event) => {
        event.stopPropagation()
        useUI.getState().setHoveredNode({ kind: 'void', id, index })
      }}
      onPointerOut={(event) => {
        event.stopPropagation()
        const { hoveredNode, setHoveredNode } = useUI.getState()
        if (isHovering(hoveredNode, id, index)) setHoveredNode(null)
      }}
      // The handle takes the click, so the selected void is not deselected by it. A finger's tap picks the node (v20 rule 5).
      onClick={(event) => {
        event.stopPropagation()
        if (tappedNode(event)) useUI.getState().setPickedNode({ kind: 'void', id, index })
      }}
    >
      <circleGeometry args={[HANDLE_RADIUS, 24]} />
      {/* Transparent, as its rim is, so the rim draws first. */}
      <meshBasicMaterial color={handleColor(hovered || held)} transparent depthTest={false} depthWrite={false} />
      <HandleRim shape="circle" radius={HANDLE_RADIUS} renderOrder={10} />
    </mesh>
  )
}

/** The outline of the selected void. */
function Outline({ nodes }: { nodes: readonly Vec2[] }) {
  const outline = useMemo(() => [...nodes, nodes[0]].map(({ x, z }) => [x, OUTLINE_Y, z] as [number, number, number]), [nodes])
  // Over everything, as the handles are: a void's edges often lie on walls, which would hide it.
  return <Line points={outline} color={HANDLE_COLOR} lineWidth={3} depthTest={false} renderOrder={1} raycast={noRaycast} />
}

/**
 * Edit mode's handles on the selected void, with its outline and the shape being dragged filled in. v39 (SPEC v39
 * rule 3): a sphere at each edge's middle bends it, as a floor's; a round void has none.
 */
function Points({ shape }: { shape: Void }) {
  const { drag, handlersFor } = useVoidDrag(shape)
  // Mounted only while the handles show, so unmounting is what abandons a bend.
  const { bend, handlersFor: bendHandlersFor } = useEdgeBend(shape, true, 'void')
  // v39 (SPEC v39 rule 2): what is drawn is the outline with its curves; the handles stand on the points.
  const outlined = drag ? { nodes: drag.nodes, bulges: drag.bulges } : bend ? bend.floor : shape
  const nodes = outlined.nodes
  const outline = floorOutline(outlined)
  return (
    <>
      {drag || bend ? <DragFill nodes={outline} invalid={drag ? !drag.valid : bend?.refused !== null} /> : null}
      <Outline nodes={outline} />
      {nodes.map((node, index) => (
        <Handle key={index} id={shape.id} index={index} at={node} held={drag?.index === index} handlers={handlersFor(index)} />
      ))}
      {!drag && nodes.length >= 3
        ? nodes.map((_, index) => {
            const edge = edgeOf(nodes, floorBulges(outlined), index)
            return <BendHandle key={`edge:${index}`} at={pointAt(edge, arcLength(edge) / 2)} y={HANDLE_Y} held={bend?.index === index} handlers={bendHandlersFor(index)} />
          })
        : null}
    </>
  )
}

/** The selected void: its outline, and its points in edit mode (SPEC v9 Q7). Leaving edit mode abandons a drag. */
function Selected({ shape }: { shape: Void }) {
  const editing = useEditing()
  const waits = useWaits()
  return editing && !waits ? <Points shape={shape} /> : <Outline nodes={floorOutline(shape)} />
}

function DragFill({ nodes, invalid }: { nodes: readonly Vec2[]; invalid: boolean }) {
  const geometry = useFloorGeometry(nodes, PREVIEW_Y)
  return <mesh geometry={geometry} material={previewMaterial(invalid)} raycast={noRaycast} />
}

// Everything here is measured from the void's level, and the group stands it there.
function VoidView({ shape }: { shape: Void }) {
  const { base, relation } = useLevelPlace(shape.levelId)
  // Under any other tool a void neither answers nor shows; under select it does from any shown level.
  const selecting = useUI((s) => s.tool === 'select') && relation !== 'above'
  const painting = useUI((s) => s.tool === 'paint')
  const selected = useUI((s) => s.selection?.kind === 'void' && s.selection.id === shape.id)
  // v14: a hidden void draws no railing and takes no click; its hole is still cut (by the slabs).
  const hidden = useIsHidden('void', shape)
  if (relation === 'above' || hidden) return null
  return (
    <group position-y={base} userData={pickData({ selection: { kind: 'void', id: shape.id } })}>
      {/* v55 (SPEC v55 rule 46): its railing is clicked too. */}
      <group {...(selecting ? { onClick: selects({ kind: 'void', id: shape.id }), onPointerDown: keepsPress } : {})}>
        <Railing shape={shape} pickable={relation === 'active' || selecting || painting} />
      </group>
      {selecting ? <PickSurface id={shape.id} nodes={floorOutline(shape)} /> : null}
      {/* Unmounted by leaving its level or the select tool, which abandons a drag. */}
      {selecting && selected ? <Selected shape={shape} /> : null}
    </group>
  )
}

// Compared by value: every commit clones the whole doc, so identities always change.
const StoredVoid = memo(VoidView, (before, after) => JSON.stringify(before.shape) === JSON.stringify(after.shape))

export function StoredVoids() {
  const voids = useView((v) => v.voids)
  return Object.values(voids).map((shape) => <StoredVoid key={shape.id} shape={shape} />)
}
