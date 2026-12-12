// Renders the railings and, while the railing tool is on, its drawing.
import { useUI } from '../../core/ui'
import { RailingMeshes } from './RailingMeshes'
import { RailingTool } from './RailingTool'

export function RailingLayer() {
  const tool = useUI((s) => s.tool)
  return (
    <>
      <RailingMeshes />
      {tool === 'railing' ? <RailingTool /> : null}
    </>
  )
}
