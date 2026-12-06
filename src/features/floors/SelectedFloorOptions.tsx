// The card of a selected floor: edits that floor, one commit per change.
import { floorSidesPart, floorTopPart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { FinishPicker } from '../../hud/FinishPicker'
import { HeightStepper } from './FloorControls'
import { editFloorHeight } from './floorEdit'

export function SelectedFloorOptions() {
  const id = useUI((s) => (s.selection?.kind === 'floor' ? s.selection.id : undefined))
  const floor = useHouse((s) => (id ? s.doc.floors[id] : undefined))
  if (!floor) return null
  // A platform has a top and sides; a flat floor only a top.
  const parts = [{ key: 'top', label: 'Top', part: floorTopPart(floor.id) }]
  if (floor.height > 0) parts.push({ key: 'sides', label: 'Sides', part: floorSidesPart(floor.id) })
  return (
    <>
      <HeightStepper value={floor.height} onChange={(height) => editFloorHeight(floor.id, height)} />
      <FinishPicker key={floor.id} parts={parts} />
    </>
  )
}
