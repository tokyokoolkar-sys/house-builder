// The selected roof's node handles: hover to mark a point, drag to move it.
import type { ThreeEvent } from '@react-three/fiber'
import { WALL_HEIGHT, COLOR_POP } from '../../core/constants'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import type { Vec2 } from '../../core/types'
import { useGroundPointer } from '../../scene/groundPointer'
import { closingError, snapRoofPoint, wallCorners } from './draft'
import { useRoofDraft } from './roofDraft'

const HANDLE_RADIUS = 0.13
const CREAM = '#fbf4e6'

const samePoints = (a: readonly Vec2[], b: readonly Vec2[]) =>
  a.length === b.length && a.every((p, i) => p.x === b[i].x && p.z === b[i].z)

/** Ends a drag. Applies the new outline only when `apply` and it is valid; otherwise the roof snaps back. */
function finishDrag(apply: boolean): void {
  const { drag, setDrag } = useRoofDraft.getState()
  setDrag(null)
  if (!drag || !apply) return
  const house = useHouse.getState()
  const roof = house.doc.roofs[drag.id]
  if (!roof || samePoints(roof.nodes, drag.nodes)) return
  const problem = closingError(drag.nodes, roof.style)
  if (problem) return useUI.getState().toast(problem)
  house.commit('Move roof point', (draft) => {
    draft.roofs[drag.id].nodes = drag.nodes.map((p) => ({ x: p.x, z: p.z }))
  })
}

function Handle({ id, index, position, active }: { id: string; index: number; position: Vec2; active: boolean }) {
  const hovered = useUI((s) => s.hoveredNode?.kind === 'roof' && s.hoveredNode.id === id && s.hoveredNode.index === index)

  const press = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0) return
    // The handle takes the press; the ground behind it must not start a placement.
    event.stopPropagation()
    const roof = useHouse.getState().doc.roofs[id]
    if (roof) useRoofDraft.getState().setDrag({ id, index, nodes: roof.nodes.map((p) => ({ x: p.x, z: p.z })) })
  }
  const hover = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    useUI.getState().setHoveredNode({ kind: 'roof', id, index })
  }
  // Only clears the hover if it is still this handle's: another may have taken it already.
  const unhover = () => {
    const { hoveredNode, setHoveredNode } = useUI.getState()
    if (hoveredNode?.kind === 'roof' && hoveredNode.id === id && hoveredNode.index === index) setHoveredNode(null)
  }

  return (
    <mesh
      position={[position.x, WALL_HEIGHT, position.z]}
      renderOrder={2}
      onPointerDown={press}
      onPointerOver={hover}
      onPointerOut={unhover}
    >
      <sphereGeometry args={[HANDLE_RADIUS, 16, 12]} />
      <meshBasicMaterial color={hovered || active ? COLOR_POP : CREAM} depthTest={false} />
    </mesh>
  )
}

/** Mounted only in the select tool. The drag is followed over the ground, which sees every move. */
export function RoofHandles() {
  const selectedId = useUI((s) => (s.selection?.kind === 'roof' ? s.selection.id : null))
  const roof = useHouse((s) => (selectedId ? s.doc.roofs[selectedId] : undefined))
  const drag = useRoofDraft((s) => (s.drag && s.drag.id === selectedId ? s.drag : null))

  useGroundPointer(WALL_HEIGHT, {
    onMove: (point, event) => {
      const current = useRoofDraft.getState().drag
      if (!current) return
      // Released where the ground never heard it: give the drag up.
      if (!(event.buttons & 1)) return finishDrag(false)
      const snapped = snapRoofPoint(point, wallCorners(useHouse.getState().doc))
      const before = current.nodes[current.index]
      if (before.x === snapped.x && before.z === snapped.z) return
      const nodes = current.nodes.map((p, i) => (i === current.index ? snapped : p))
      useRoofDraft.getState().setDrag({ ...current, nodes })
    },
    onUp: () => finishDrag(true),
  })

  if (!roof || !selectedId) return null
  const nodes = drag ? drag.nodes : roof.nodes
  return (
    <>
      {nodes.map((p, index) => (
        <Handle
          key={index}
          id={selectedId}
          index={index}
          position={p}
          active={drag?.index === index}
        />
      ))}
    </>
  )
}
