// The card of a selected floor: edits that floor, one commit per change.
import { floorSidesPart, floorTopPart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { FinishPicker } from '../../hud/FinishPicker'
import { GROUND_LEVEL_ID, SUNKEN_DEPTH_MAX } from '../../core/constants'
import { HeightField } from './FloorControls'
import { editFloorHeight } from './floorEdit'
import { RailingOnFreeEdges } from '../railings/RailingOnFreeEdges'

export function SelectedFloorOptions() {
  const id = useUI((s) => (s.selection?.kind === 'floor' ? s.selection.id : undefined))
  const floor = useHouse((s) => (id ? s.doc.floors[id] : undefined))
  if (!floor) return null
  // A platform has a top and sides; a flat floor only a top. A sunken floor (v13) has sides too: its pit's walls.
  const parts = [{ key: 'top', label: 'Top', part: floorTopPart(floor.id) }]
  if (floor.height !== 0) parts.push({ key: 'sides', label: 'Sides', part: floorSidesPart(floor.id) })
  const min = floor.levelId === GROUND_LEVEL_ID ? -SUNKEN_DEPTH_MAX : 0
  return (
    <>
      <HeightField value={floor.height} min={min} onChange={(height) => editFloorHeight(floor.id, height)} />
      <FinishPicker key={floor.id} parts={parts} />
      <RailingOnFreeEdges kind="floor" id={floor.id} />
    </>
  )
}
