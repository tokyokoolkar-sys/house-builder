// Renders the railings, the selected one's handles, and, while the railing tool is on, its drawing.
import { useUI } from '../../core/ui'
import { RailingHandles } from './RailingHandles'
import { RailingMeshes } from './RailingMeshes'
import { RailingTool } from './RailingTool'

export function RailingLayer() {
  const tool = useUI((s) => s.tool)
  return (
    <>
      <RailingMeshes />
      {tool === 'select' ? <RailingHandles /> : null}
      {tool === 'railing' ? <RailingTool /> : null}
    </>
  )
}
