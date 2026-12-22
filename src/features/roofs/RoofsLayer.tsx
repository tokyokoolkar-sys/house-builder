// Renders the roofs and whichever controller the active tool needs.
import { useUI } from '../../core/ui'
import { RoofHandles } from './RoofHandles'
import { RoofMeshes } from './RoofMeshes'
import { RoofCeilings } from './RoofCeilings'
import { RoofBeams } from './RoofBeams'
import { RoofTool } from './RoofTool'
import { Skylights } from '../shapes/skylight/Skylights'

export function RoofsLayer() {
  const tool = useUI((s) => s.tool)
  // Roofs hide under the cutaway and down modes, except while the roof tool is at work on them.
  const hidden = useUI((s) => s.cutaway !== 'up' && s.tool !== 'roof')
  return (
    <>
      {hidden ? null : <RoofMeshes />}
      {hidden ? null : <RoofCeilings />}
      {hidden ? null : <RoofBeams />}
      {hidden ? null : <Skylights />}
      {tool === 'roof' ? <RoofTool /> : null}
      {tool === 'select' && !hidden ? <RoofHandles /> : null}
    </>
  )
}
