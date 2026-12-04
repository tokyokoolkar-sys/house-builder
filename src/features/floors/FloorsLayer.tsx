import { useUI } from '../../core/ui'
import { AutoFloors } from './AutoFloors'
import { FloorTool } from './FloorTool'
import { StoredFloors } from './FloorMeshes'

/** Always mounted; only the floor tool's controller is mounted while its tool is active. */
export function FloorsLayer() {
  const tool = useUI((s) => s.tool)
  return (
    <>
      <AutoFloors />
      <StoredFloors />
      {tool === 'floor' ? <FloorTool /> : null}
    </>
  )
}
