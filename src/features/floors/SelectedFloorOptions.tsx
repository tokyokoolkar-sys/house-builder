// The card of a selected floor: edits that floor, one commit per change.
import { floorSidesPart, floorTopPart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { FinishPicker } from '../../hud/FinishPicker'
import { GROUND_LEVEL_ID, SUNKEN_DEPTH_MAX } from '../../core/constants'
import { HeightField } from './FloorControls'
import { SELECTED_FLOOR_KINDS } from './selectedFloorKinds'
import { editFloorHeight } from './floorEdit'
import { RailingOnFreeEdges } from '../railings/RailingOnFreeEdges'
import { SmoothPointsRow } from './SmoothPointsRow'
import { SmoothBlendRow } from './SmoothBlendRow'
import { FollowedBy, FollowRow, FollowsGroup } from '../follow/FollowRows'

export function SelectedFloorOptions() {
  const id = useUI((s) => (s.selection?.kind === 'floor' ? s.selection.id : undefined))
  const floor = useHouse((s) => (id ? s.doc.floors[id] : undefined))
  if (!floor) return null
  // A platform has a top and sides; a flat floor only a top. A sunken floor (v13) has sides too: its pit's walls.
  // v19: the selected floor's own card offers the ground finishes too (SPEC v19 rule 5); Paint and rooms stay indoor.
  // v24d: a drawn floor can also be switched to glass (and shows its pressed tile); rooms and paint never do.
  const parts = [{ key: 'top', label: 'Top', part: floorTopPart(floor.id, SELECTED_FLOOR_KINDS) }]
  if (floor.height !== 0) parts.push({ key: 'sides', label: 'Sides', part: floorSidesPart(floor.id) })
  const min = floor.levelId === GROUND_LEVEL_ID ? -SUNKEN_DEPTH_MAX : 0
  // v48 (SPEC v48 rules 5 and 20): a linked follower's shape and height are its source's: no rows that edit them.
  const linked = floor.follower !== undefined
  return (
    <>
      <FollowsGroup kind="floor" id={floor.id} />
      {linked ? null : <HeightField value={floor.height} min={min} onChange={(height) => editFloorHeight(floor.id, height)} />}
      <FinishPicker key={floor.id} parts={parts} />
      {linked ? null : <SmoothPointsRow kind="floor" id={floor.id} />}
      {linked ? null : <SmoothBlendRow kind="floor" id={floor.id} />}
      <RailingOnFreeEdges kind="floor" id={floor.id} />
      <FollowRow kind="floor" id={floor.id} />
      <FollowedBy id={floor.id} />
    </>
  )
}
