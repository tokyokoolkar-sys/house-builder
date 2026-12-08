import { useUI } from '../../core/ui'
import { AutoFloors } from './AutoFloors'
import { FloorArrows } from './FloorArrows'
import { FloorSideArrows } from './FloorSideArrows'
import { FloorTool } from './FloorTool'
import { StoredFloors } from './FloorMeshes'

/**
 * Always mounted; only the floor tool's controller is mounted while its tool is active and in Floor mode.
 * In Void mode the voids feature's own controller takes the clicks.
 */
export function FloorsLayer() {
  const drawing = useUI((s) => s.tool === 'floor' && s.floorMode === 'floor')
  const levelId = useUI((s) => s.activeLevelId)
  return (
    <>
      <AutoFloors />
      <StoredFloors />
      <FloorArrows />
      <FloorSideArrows />
      {drawing ? <FloorTool key={levelId} /> : null}
    </>
  )
}
