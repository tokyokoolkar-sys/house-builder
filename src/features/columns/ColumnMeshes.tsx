// The saved columns. Under the select tool a click selects one and a press on a selected one moves it;
// under other tools they neither react nor block, so the wall, ground or roof behind gets the event.
import type { ThreeEvent } from '@react-three/fiber'
import { memo, useEffect, useMemo } from 'react'
import { BoxGeometry, CylinderGeometry, Mesh, Plane, Vector3 } from 'three'
import { bottomOf, useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useView } from '../../core/view'
import type { Column, ColumnSection } from '../../core/types'
import { useUI } from '../../core/ui'
import { surfaceMaterial } from '../finishes/materials'
import { axialRoundUVs, metricUVs } from '../finishes/uv'
import { clearSnapMark, eventSnapRadius } from '../snapping'
import { beginColumnDrag, endColumnDrag, pastClickSlop, updateColumnDrag, useColumnDrag } from './columnDrag'
import { snapColumnPoint, visibleHeight } from './columnRules'
import { pickData } from '../../core/pick'
import { useIsHidden } from '../../core/visibility'
import { clickSlop } from '../../core/pointer'

const ROUND_SIDES = 24
const noRaycast = () => null

/** Re-levelled to the press's height on every move, so the grip stays where it was taken. */
const gripPlane = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()

/** The column's solid, standing on y = 0, its texture laid in metres. Shared with the placement ghost. */
export function ColumnGeometry({ section, width, height }: { section: ColumnSection; width: number; height: number }) {
  const geometry = useMemo(
    () =>
      section === 'round'
        ? // v19: the grain runs up a round column, not round it (axialRoundUVs).
          axialRoundUVs(new CylinderGeometry(width / 2, width / 2, height, ROUND_SIDES), width, height)
        : metricUVs(new BoxGeometry(width, height, width)),
    [section, width, height],
  )
  useEffect(() => () => geometry.dispose(), [geometry])
  return <primitive object={geometry} attach="geometry" />
}

function ColumnMesh({ column }: { column: Column }) {
  // While the column is dragged, it is drawn where the drag has it.
  const drawn = useColumnDrag((s) => (s.drag?.id === column.id ? s.drag.column : column))
  const cutaway = useUI((s) => s.cutaway)
  const selected = useUI((s) => s.selection?.kind === 'column' && s.selection.id === column.id)
  // A column stands on its level's floor. Any shown column answers the select tool; only the active level's are cut.
  const place = useLevelPlace(column.levelId)
  const selecting = useUI((s) => s.tool === 'select') && place.relation !== 'above'
  const painting = useUI((s) => s.tool === 'paint') && place.relation !== 'above'
  // v14 rule 12: the measure tool lands on a column's faces; its clicks still select nothing (handlers are select-only).
  const measuring = useUI((s) => s.tool === 'measure') && place.relation !== 'above'
  const height = visibleHeight(drawn.height, cutaway, place.relation === 'active')
  const hidden = useIsHidden('column', column)

  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > clickSlop()) return
    event.stopPropagation()
    useUI.getState().setSelection({ kind: 'column', id: column.id })
  }
  // Only a selected column moves. A press on an unselected one selects it on click.
  const press = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0 || !selected) return
    event.stopPropagation()
    beginColumnDrag(column, 'move', event)
  }
  const move = (event: ThreeEvent<PointerEvent>) => {
    const { drag } = useColumnDrag.getState()
    // Checked before stopPropagation: a handle's drag passing over the body must reach the handle.
    if (!drag || drag.kind !== 'move' || drag.id !== column.id || !drag.grip) return
    event.stopPropagation()
    // The button is no longer down, so the release went unseen: give the drag up, commit nothing.
    if (!(event.buttons & 1)) return endColumnDrag(false)
    if (!pastClickSlop(drag, event)) return
    // The ground point under the pointer, on the press's height: a column pressed high does not jump to the ground behind it.
    gripPlane.constant = -drag.grip.y
    if (!event.ray.intersectPlane(gripPlane, hit)) return
    const point = { x: hit.x + drag.grip.offset.x, z: hit.z + drag.grip.offset.z }
    const at = snapColumnPoint(point, useHouse.getState().doc, drag.column.levelId, drag.column.width, {
      radius: eventSnapRadius(event, hit, drag.grip.y),
      y: drag.grip.y,
      ctrlKey: event.nativeEvent.ctrlKey,
    })
    if (at.x === drag.column.at.x && at.z === drag.column.at.z) return
    updateColumnDrag({ ...drag.column, at })
  }

  if (place.relation === 'above' || hidden) return null
  return (
    <mesh
      // v13: a column on a platform stands on it.
      position={[drawn.at.x, place.base + bottomOf(drawn) + height / 2, drawn.at.z]}
      material={surfaceMaterial('trim', drawn.finish)}
      castShadow
      receiveShadow
      // Mesh.prototype.raycast is the default; the no-op keeps the column out of other tools' picks.
      raycast={selecting || painting || measuring ? Mesh.prototype.raycast : noRaycast}
      userData={pickData({ selection: { kind: 'column', id: column.id }, part: 'body' })}
      onClick={selecting ? select : undefined}
      onPointerDown={selecting ? press : undefined}
      onPointerMove={selecting ? move : undefined}
    >
      <ColumnGeometry section={drawn.section} width={drawn.width} height={height} />
    </mesh>
  )
}

// Compared by value: every commit clones the whole doc, so identities always change.
const MemoColumnMesh = memo(ColumnMesh, (before, after) => JSON.stringify(before.column) === JSON.stringify(after.column))

export function ColumnMeshes() {
  const columns = useView((v) => v.columns)
  // The marker of a column drag clears when the drag ends, however it ends (release, Esc, tool change).
  const dragging = useColumnDrag((s) => s.drag !== null)
  useEffect(() => {
    if (!dragging) clearSnapMark()
  }, [dragging])
  return Object.values(columns).map((column) => <MemoColumnMesh key={column.id} column={column} />)
}
