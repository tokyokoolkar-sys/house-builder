// The saved columns. Under the select tool a click selects one and a press on a selected one moves it;
// under other tools they neither react nor block, so the wall, ground or roof behind gets the event.
import { Edges } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import { memo } from 'react'
import { Mesh, Plane, Vector3 } from 'three'
import { COLOR_POP } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { Column, ColumnSection } from '../../core/types'
import { useUI } from '../../core/ui'
import { beginColumnDrag, endColumnDrag, updateColumnDrag, useColumnDrag } from './columnDrag'
import { snapColumnPoint, visibleHeight } from './columnRules'

/** A left press that travelled further than this was a drag, not a click. */
const CLICK_SLOP_PX = 4
const ROUND_SIDES = 24
const STEEL = '#2b2e33'
const noRaycast = () => null

const GROUND = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()

/** The column's solid, standing on y = 0. Shared with the placement ghost. */
export function ColumnGeometry({ section, width, height }: { section: ColumnSection; width: number; height: number }) {
  return section === 'round' ? (
    <cylinderGeometry args={[width / 2, width / 2, height, ROUND_SIDES]} />
  ) : (
    <boxGeometry args={[width, height, width]} />
  )
}

function ColumnMesh({ column }: { column: Column }) {
  // While the column is dragged, it is drawn where the drag has it.
  const drawn = useColumnDrag((s) => (s.drag?.id === column.id ? s.drag.column : column))
  const cutaway = useUI((s) => s.cutaway)
  const selected = useUI((s) => s.selection?.kind === 'column' && s.selection.id === column.id)
  const selecting = useUI((s) => s.tool === 'select')
  const height = visibleHeight(drawn.height, cutaway)

  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > CLICK_SLOP_PX) return
    event.stopPropagation()
    useUI.getState().setSelection({ kind: 'column', id: column.id })
  }
  // Only a selected column moves. A press on an unselected one selects it on click.
  const press = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0 || !selected) return
    event.stopPropagation()
    beginColumnDrag(column, 'Move column', event.target as Element, event.pointerId)
  }
  const move = (event: ThreeEvent<PointerEvent>) => {
    const { drag } = useColumnDrag.getState()
    if (!drag || drag.id !== column.id) return
    event.stopPropagation()
    // The button is no longer down, so the release went unseen: give the drag up, commit nothing.
    if (!(event.buttons & 1)) return endColumnDrag(false)
    if (!event.ray.intersectPlane(GROUND, hit)) return
    const at = snapColumnPoint({ x: hit.x, z: hit.z }, useHouse.getState().doc)
    if (at.x === drag.column.at.x && at.z === drag.column.at.z) return
    updateColumnDrag({ ...drag.column, at })
  }

  return (
    <mesh
      position={[drawn.at.x, height / 2, drawn.at.z]}
      castShadow
      receiveShadow
      // Mesh.prototype.raycast is the default; the no-op keeps the column out of other tools' picks.
      raycast={selecting ? Mesh.prototype.raycast : noRaycast}
      onClick={selecting ? select : undefined}
      onPointerDown={selecting ? press : undefined}
      onPointerMove={selecting ? move : undefined}
    >
      <ColumnGeometry section={drawn.section} width={drawn.width} height={height} />
      <meshStandardMaterial color={STEEL} metalness={0.7} roughness={0.35} />
      {selected ? <Edges color={COLOR_POP} lineWidth={2} raycast={noRaycast} /> : null}
    </mesh>
  )
}

// Compared by value: every commit clones the whole doc, so identities always change.
const MemoColumnMesh = memo(ColumnMesh, (before, after) => JSON.stringify(before.column) === JSON.stringify(after.column))

export function ColumnMeshes() {
  const columns = useHouse((s) => s.doc.columns)
  return Object.values(columns).map((column) => <MemoColumnMesh key={column.id} column={column} />)
}
