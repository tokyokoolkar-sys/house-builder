// Renders the railings, the selected one's handles, and, while the railing tool is on, its drawing.
import { useUI } from '../../core/ui'
import { RailingClicks } from './RailingClicks'
import { RailingHandles } from './RailingHandles'
import { RailingMeshes } from './RailingMeshes'
import { RailingTool } from './RailingTool'

export function RailingLayer() {
  const tool = useUI((s) => s.tool)
  return (
    <>
      <RailingMeshes />
      <RailingClicks />
      {tool === 'select' ? <RailingHandles /> : null}
      {tool === 'railing' ? <RailingTool /> : null}
    </>
  )
}
