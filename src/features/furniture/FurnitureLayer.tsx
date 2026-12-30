// v18: the furniture, the tool while it is on, and the zones' layer (track Z) beside them.
import { useEffect } from 'react'
import { useToolKey } from '../../core/toolKeys'
import { useUI } from '../../core/ui'
import { useWaits } from '../../scene/handled'
import { endFurnitureDrag, useFurnitureDrag } from './furnitureDrag'
import { FurnitureArrows } from './FurnitureArrows'
import { FurnitureMeshes } from './FurnitureMeshes'
import { FurnitureTool } from './FurnitureTool'
import { ZonesLayer } from './ZonesLayer'

/** Mounted only under the select tool. Leaving the tool drops a drag in progress; Esc takes it back. */
function SelectedFurniture() {
  useToolKey('Escape', () => {
    if (!useFurnitureDrag.getState().drag) return false
    endFurnitureDrag(false)
    return true
  })
  useEffect(() => () => endFurnitureDrag(false), [])
  return null
}

export function FurnitureLayer() {
  const tool = useUI((s) => s.tool)
  const editing = useUI((s) => s.editing)
  const waits = useWaits()
  return (
    <>
      <FurnitureMeshes />
      <ZonesLayer />
      {tool === 'furniture' ? <FurnitureTool /> : null}
      {tool === 'select' ? <SelectedFurniture /> : null}
      {/* v57 (SPEC v57 rule 16) */}
      {tool === 'select' && !editing && !waits ? <FurnitureArrows /> : null}
    </>
  )
}
