// The card of a selected floor: edits that floor, one commit per change.
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { HeightStepper, MaterialSwatches, SideSwatches } from './FloorControls'
import { editFloorHeight, editFloorMaterial, editFloorSides } from './floorEdit'

export function SelectedFloorOptions() {
  const id = useUI((s) => (s.selection?.kind === 'floor' ? s.selection.id : undefined))
  const floor = useHouse((s) => (id ? s.doc.floors[id] : undefined))
  if (!floor) return null
  return (
    <>
      <MaterialSwatches value={floor.finish.kind} onChange={(material) => editFloorMaterial(floor.id, material)} />
      <HeightStepper value={floor.height} onChange={(height) => editFloorHeight(floor.id, height)} />
      {floor.height > 0 ? (
        <SideSwatches value={floor.sideFinish.color} onChange={(color) => editFloorSides(floor.id, color)} />
      ) : null}
    </>
  )
}
