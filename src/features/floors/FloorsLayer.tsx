import { useUI } from '../../core/ui'
import { AutoFloors } from './AutoFloors'
import { FloorArrows } from './FloorArrows'
import { FloorSideArrows } from './FloorSideArrows'
import { FloorTool } from './FloorTool'
import { RoomFloorTool } from './RoomFloorTool'
import { useFloorMode } from './roomFloors'
import { StoredFloors } from './FloorMeshes'

/**
 * Always mounted; only the floor tool's controller is mounted while its tool is active and in Floor mode, or v49's
 * Room mode's. In Void mode the voids feature's own controller takes the clicks.
 */
export function FloorsLayer() {
  const mode = useFloorMode()
  const active = useUI((s) => s.tool === 'floor')
  const levelId = useUI((s) => s.activeLevelId)
  return (
    <>
      <AutoFloors />
      <StoredFloors />
      <FloorArrows />
      <FloorSideArrows />
      {active && mode === 'floor' ? <FloorTool key={levelId} /> : null}
      {active && mode === 'room' ? <RoomFloorTool key={levelId} /> : null}
    </>
  )
}
