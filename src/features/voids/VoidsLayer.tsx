import { useUI } from '../../core/ui'
import { StoredVoids } from './VoidMeshes'
import { VoidSideArrows } from './VoidSideArrows'
import { VoidTool } from './VoidTool'

/** Always mounted; the drawing controller only while the floor tool is in Void mode, one per level. */
export function VoidsLayer() {
  const drawing = useUI((s) => s.tool === 'floor' && s.floorMode === 'void')
  const levelId = useUI((s) => s.activeLevelId)
  return (
    <>
      <StoredVoids />
      <VoidSideArrows />
      {drawing ? <VoidTool key={levelId} /> : null}
    </>
  )
}
